package e2e

import (
	"database/sql"
	"fmt"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/ory/dockertest/v3"
	"github.com/stretchr/testify/require"
)

// 整个 e2e 包共用一个 MySQL 服务端。
//
// ── 为什么不是「每个测试文件各起一个容器」 ─────────────────────────────────
//
// 改造前，33 个测试文件各自复制了一段 dockertest 代码：NewPool → Run("mysql")
// → Retry 等端口就绪 → 连上 → 铺 schema → 退出时 Purge。整套串行跑
// (`go test -parallel=1`) 就是**串行起 33 个 MySQL 容器**，每个容器都要
// 等最多 90~300 秒才就绪。
//
// 这正是 2026-11-12 起该 job 连续 17 次全败、每次烧掉 45~64 分钟 runner
// 时间的根因 —— 作者自己在 admin_test.go 里就记过:
//
//	"the default deadline flakes TestAdmin_Stats_* on the 2nd+ container"
//
// 即「docker host 一忙，第 2 个及以后的容器就会 flake」。第一个容器往往没事，
// 第二个开始就撞满 MaxWait，整套 45 分钟超时把额度烧光，0 分钟花在成功运行上。
//
// ── 现在怎么做 ───────────────────────────────────────────────────────────
//
// TestMain 里准备**一个** MySQL 服务端，每个测试文件在同一个服务实例上建出
// 自己专属的数据库。数据库之间天然隔离，测试语义完全不变，但：
//
//	容器数        33 → 1
//	启动等待      33 × (最长 300s) → 1 × (最长 300s)
//	失败时的额度消耗  撞满 45 分钟 → 几分钟
//
// 另外支持用环境变量指向一个外部 MySQL（本地开发、或 CI 用 service container
// 代替 dockertest 时）:
//	SP2_E2E_MYSQL_HOST / _PORT / _USER / _PASSWORD
//	SP2_E2E_MYSQL_ADMIN_USER / _ADMIN_PASSWORD（建库权限，默认同 _USER）
//
// 不设置这些变量时，行为与改造前一致：用 dockertest 起容器。

const (
	mySQLImage        = "mysql"
	mySQLTag          = "8.0"
	mySQLRootPassword = "root_pw"
	mySQLAppUser      = "ai_academy"
	mySQLAppPassword  = "ai_academy_pass"
)

// sharedServer 是整个包共用的那个 MySQL 服务端。
//
// 懒加载：只有真的有测试跑起来、需要连库时才准备服务端。CI 里有一道
// "只编译不运行" 的门禁（go test -run '^$' ./test/e2e），如果 TestMain
// 无条件起容器，那道门禁也会白白起一个 MySQL。
var (
	sharedServerOnce sync.Once
	sharedServer     *mySQLServer
	sharedServerErr  error
)

// sharedAdminPool 是共用的管理连接池（建库用），整个测试过程只开一个。
var sharedAdminPool *sql.DB

// ensureSharedServer 懒准备共用服务端，并返回它。
func ensureSharedServer(t *testing.T) *mySQLServer {
	t.Helper()
	sharedServerOnce.Do(func() {
		sharedServer, sharedServerErr = startSharedMySQL()
	})
	require.NoError(t, sharedServerErr, "prepare shared mysql server")
	require.NotNil(t, sharedServer, "shared mysql server must be ready")
	return sharedServer
}

// mySQLServer 描述一个 MySQL 服务端实例的连接信息。
type mySQLServer struct {
	host      string
	port      string
	adminUser string
	adminPass string
	appUser   string
	appPass   string
	// closeFn 在 TestMain 结束时释放资源（外部实例时为 nil）。
	closeFn func()
}

// dsn 拼出连到该服务端某个数据库的 DSN。dbName 为空串表示连到实例本身。
func (s *mySQLServer) dsn(user, password, dbName string) string {
	return fmt.Sprintf(
		"%s:%s@tcp(%s:%s)/%s?parseTime=true&charset=utf8mb4&collation=utf8mb4_unicode_ci&multiStatements=true",
		user, password, s.host, s.port, dbName,
	)
}

// Close 释放该服务端占用的资源。外部实例没有需要释放的东西。
func (s *mySQLServer) Close() {
	if s.closeFn != nil {
		s.closeFn()
		s.closeFn = nil
	}
}

// startSharedMySQL 准备整个包共用的 MySQL 服务端。
//
// 优先用外部实例（环境变量指定），否则用 dockertest 起一个容器。
func startSharedMySQL() (*mySQLServer, error) {
	if host := os.Getenv("SP2_E2E_MYSQL_HOST"); host != "" {
		srv := &mySQLServer{
			host:      host,
			port:      envOr("SP2_E2E_MYSQL_PORT", "3306"),
			adminUser: envOr("SP2_E2E_MYSQL_ADMIN_USER", envOr("SP2_E2E_MYSQL_USER", mySQLAppUser)),
			adminPass: envOr("SP2_E2E_MYSQL_ADMIN_PASSWORD", envOr("SP2_E2E_MYSQL_PASSWORD", mySQLAppPassword)),
			appUser:   envOr("SP2_E2E_MYSQL_USER", mySQLAppUser),
			appPass:   envOr("SP2_E2E_MYSQL_PASSWORD", mySQLAppPassword),
		}
		if err := waitMySQLReady(srv, srv.adminUser, srv.adminPass, 120*time.Second); err != nil {
			return nil, fmt.Errorf("external mysql %s:%s never became ready: %w", srv.host, srv.port, err)
		}
		// 外部实例的管理账号未必有 CREATE USER 权限（比如只给了业务库权限）。
		// 建不出来不算致命 —— 应用账号可能早就存在且可用。能连上就继续。
		if err := ensureAppUser(srv); err != nil {
			if probeErr := srv.probeAppUser(); probeErr != nil {
				return nil, fmt.Errorf("app user %s unusable on external mysql: %w", srv.appUser, probeErr)
			}
		}
		return srv, nil
	}

	pool, err := dockertest.NewPool("")
	if err != nil {
		return nil, fmt.Errorf("dockertest pool: %w", err)
	}
	// 整个包只等这一次，给足时间。
	pool.MaxWait = 300 * time.Second

	// 只给 root 密码 —— 每个测试文件用哪个数据库是运行时才决定的，
	// 数据库由 connectTestDB 动态创建。
	resource, err := pool.Run(mySQLImage, mySQLTag, []string{
		"MYSQL_ROOT_PASSWORD=" + mySQLRootPassword,
	})
	if err != nil {
		return nil, fmt.Errorf("run mysql container: %w", err)
	}

	srv := &mySQLServer{
		host:      "127.0.0.1",
		port:      resource.GetPort("3306/tcp"),
		adminUser: "root",
		adminPass: mySQLRootPassword,
		appUser:   mySQLAppUser,
		appPass:   mySQLAppPassword,
	}
	srv.closeFn = func() { _ = pool.Purge(resource) }

	if err := waitMySQLReady(srv, srv.adminUser, srv.adminPass, 300*time.Second); err != nil {
		srv.Close()
		return nil, fmt.Errorf("mysql container never became ready: %w", err)
	}
	if err := ensureAppUser(srv); err != nil {
		srv.Close()
		return nil, err
	}
	return srv, nil
}

// waitMySQLReady 反复尝试连上服务端，直到 ping 通或超时。
func waitMySQLReady(srv *mySQLServer, user, password string, timeout time.Duration) error {
	deadline := time.Now().Add(timeout)
	var lastErr error
	for time.Now().Before(deadline) {
		db, err := sql.Open("mysql", srv.dsn(user, password, ""))
		if err == nil {
			if err = db.Ping(); err == nil {
				_ = db.Close()
				return nil
			}
			_ = db.Close()
		}
		lastErr = err
		time.Sleep(500 * time.Millisecond)
	}
	if lastErr == nil {
		lastErr = fmt.Errorf("timeout after %s", timeout)
	}
	return lastErr
}

// ensureAppUser 建出应用账号并授予全局权限 —— 每个测试文件用到的库是运行时
// 才创建的，账号必须能对任意库建表。
func ensureAppUser(srv *mySQLServer) error {
	db, err := sql.Open("mysql", srv.dsn(srv.adminUser, srv.adminPass, ""))
	if err != nil {
		return fmt.Errorf("open admin connection: %w", err)
	}
	defer db.Close()

	stmts := []string{
		fmt.Sprintf(
			"CREATE USER IF NOT EXISTS '%s'@'%%' IDENTIFIED BY '%s'",
			srv.appUser, srv.appPass,
		),
		fmt.Sprintf(
			"CREATE USER IF NOT EXISTS '%s'@'localhost' IDENTIFIED BY '%s'",
			srv.appUser, srv.appPass,
		),
		fmt.Sprintf("GRANT ALL PRIVILEGES ON *.* TO '%s'@'%%' WITH GRANT OPTION", srv.appUser),
		fmt.Sprintf("GRANT ALL PRIVILEGES ON *.* TO '%s'@'localhost' WITH GRANT OPTION", srv.appUser),
		"FLUSH PRIVILEGES",
	}
	for _, stmt := range stmts {
		if _, err := db.Exec(stmt); err != nil {
			return fmt.Errorf("prepare app user (%s): %w", stmt, err)
		}
	}
	return nil
}

// probeAppUser 试连一次应用账号，确认它确实可用。
func (s *mySQLServer) probeAppUser() error {
	db, err := sql.Open("mysql", s.dsn(s.appUser, s.appPass, ""))
	if err != nil {
		return err
	}
	defer db.Close()
	return db.Ping()
}

// connectTestDB 在共用服务端上建出本测试文件专属的数据库，连上并铺好 schema。
//
// 每个测试文件一个库，数据库之间互不干扰 —— 隔离语义与改造前「一文件一容器」
// 完全一致，但不再需要为每个文件起一次容器。
func connectTestDB(t *testing.T, dbName string) (*sql.DB, string) {
	t.Helper()
	srv := ensureSharedServer(t)

	admin := adminConn(t, srv)

	// 每次都重建库。改造前每个测试都拿到一个**全新的容器**，库自然是空的；
	// 改造后库是共用的，不重建就会有两个问题：
	//   ① 第二个测试 applySchema 撞 "Table 'users' already exists"
	//   ② 上一个测试写进去的数据会漏进下一个测试
	// 重建库比重建容器快几个数量级，语义却完全一致。
	for attempt := 0; attempt < 5; attempt++ {
		if _, err := admin.Exec("DROP DATABASE IF EXISTS `" + dbName + "`"); err == nil {
			break
		}
		// 上一个测试的连接池可能还没完全释放，稍等一下再试
		time.Sleep(200 * time.Millisecond)
	}
	_, err := admin.Exec("CREATE DATABASE `" + dbName + "`")
	require.NoError(t, err, "create database %s", dbName)

	dsn := srv.dsn(srv.appUser, srv.appPass, dbName)
	db, err := sql.Open("mysql", dsn)
	require.NoError(t, err, "open database %s", dbName)
	require.NoError(t, db.Ping(), "ping database %s", dbName)

	// 这个 db 句柄归 helper 所有 —— 每个测试都会新建一个连接池，
	// 靠各测试文件自己写 t.Cleanup 关闭并不可靠（漏一个就漏一个池）。
	// 整套有 150+ 个测试，漏关的连接池会把 MySQL 的 max_connections 撑爆
	// （Error 1040: Too many connections），后面��测试全部连不上。
	t.Cleanup(func() { _ = db.Close() })

	applySchema(t, db)
	return db, dsn
}

// adminConn 返回共用的管理连接池（有建库权限）。
//
// 建库操作不需要每个测试各开一条连接 —— 复用一个池即可，
// 免得整套测试在服务端留下几百条短命连接。
func adminConn(t *testing.T, srv *mySQLServer) *sql.DB {
	t.Helper()
	if sharedAdminPool == nil {
		db, err := sql.Open("mysql", srv.dsn(srv.adminUser, srv.adminPass, ""))
		require.NoError(t, err, "open admin connection pool")
		sharedAdminPool = db
	}
	return sharedAdminPool
}

// envOr 读环境变量，没设或为空时返回默认值。
func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
