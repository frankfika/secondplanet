import { Prisma, PrismaClient, UserRole, CourseLevel, CostType, CourseStatus, HackathonStatus, RegistrationMode, RegistrationStatus, ReviewStatus, TeamRole, SubmissionStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

function makeCoverSvg(tag: string, title: string, bgHex = '#064E3B', accentHex = '#4FD1A5'): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='800' height='450' viewBox='0 0 800 450'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0%' stop-color='${bgHex}'/><stop offset='100%' stop-color='#0F172A'/></linearGradient></defs><rect width='800' height='450' fill='url(#g)'/><circle cx='690' cy='80' r='160' fill='${accentHex}' fill-opacity='0.14'/><circle cx='640' cy='380' r='110' fill='${accentHex}' fill-opacity='0.10'/><rect x='40' y='40' width='720' height='370' rx='24' fill='none' stroke='${accentHex}' stroke-opacity='0.35' stroke-width='2'/><text x='64' y='190' font-family='monospace' font-size='16' fill='${accentHex}' letter-spacing='4'>SECONDPLANET · ${tag}</text><text x='64' y='246' font-family='sans-serif' font-weight='700' font-size='32' fill='#FFFFFF'>${title}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export async function seed() {
  const isProduction = process.env.NODE_ENV === 'production';
  const requireStrongSeedPassword = (name: string): string => {
    const value = process.env[name]?.trim();
    if (!value || value.length < 16 || /password|change-me|placeholder/i.test(value)) {
      throw new Error(`${name} must be a non-placeholder password of at least 16 characters`);
    }
    return value;
  };

  if (isProduction) {
    // Production bootstrap is allowed exactly once, on an empty business DB.
    // Never turn the development cleanup below into an accidental data reset.
    const [users, courses, degrees, hackathons, enrollments, orders] = await Promise.all([
      prisma.user.count(),
      prisma.course.count(),
      prisma.nanoDegree.count(),
      prisma.hackathon.count(),
      prisma.enrollment.count(),
      prisma.order.count(),
    ]);
    if (users + courses + degrees + hackathons + enrollments + orders > 0) {
      throw new Error('Production seed refused: business data already exists');
    }
  } else {
    // Development-only reset keeps local demo data reproducible.
    await prisma.$transaction([
      prisma.submission.deleteMany(),
      prisma.teamMember.deleteMany(),
      prisma.team.deleteMany(),
      prisma.judge.deleteMany(),
      prisma.announcement.deleteMany(),
      prisma.hackathonRegistration.deleteMany(),
      prisma.hackathon.deleteMany(),
      prisma.resource.deleteMany(),
      prisma.lesson.deleteMany(),
      prisma.chapter.deleteMany(),
      prisma.degreeCourse.deleteMany(),
      prisma.enrollment.deleteMany(),
      prisma.order.deleteMany(),
      prisma.progressRecord.deleteMany(),
      prisma.course.deleteMany(),
      prisma.nanoDegree.deleteMany(),
      prisma.refreshToken.deleteMany(),
      prisma.auditLog.deleteMany(),
      prisma.user.deleteMany(),
    ]);
  }

  // Create admin user
  const adminPassword = await bcrypt.hash(
    isProduction ? requireStrongSeedPassword('ADMIN_INITIAL_PASSWORD') : 'admin123',
    12,
  );
  const admin = await prisma.user.create({
    data: {
      email: isProduction
        ? process.env.ADMIN_EMAIL?.trim() || 'admin@secondplanet.local'
        : 'admin@secondplanet.local',
      passwordHash: adminPassword,
      name: 'SecondPlanet Admin',
      role: UserRole.admin,
      passwordResetRequired: true,
    },
  });

  // Demo 主管理员 (README §7 演示指南承诺的账号,setup-demo.sh / seed-demo.ts 都会输出这个)
  // 只在 dev 创建;production 不暴露 demo 账号
  if (!isProduction) {
    const demoEmail = 'admin@opencsg.com';
    const demoExisting = await prisma.user.findUnique({ where: { email: demoEmail } });
    if (!demoExisting) {
      await prisma.user.create({
        data: {
          email: demoEmail,
          passwordHash: adminPassword,
          name: 'OpenCSG Admin',
          role: UserRole.admin,
          passwordResetRequired: false,
        },
      });
    }
  }

  // Create test student
  const studentPassword = await bcrypt.hash(
    isProduction ? requireStrongSeedPassword('SEED_STUDENT_PASSWORD') : '123456',
    12,
  );
  const student = await prisma.user.create({
    data: {
      email: isProduction
        ? process.env.SEED_STUDENT_EMAIL?.trim() || 'student@secondplanet.local'
        : 'student@test.com',
      passwordHash: studentPassword,
      name: '测试学员',
      role: UserRole.student,
      passwordResetRequired: isProduction,
    },
  });

  console.log('Seeding badges...');
  const badges = [
    { code: 'first_enrollment', name: '启航者', description: '首次报名课程，开启学习之旅', icon: 'rocket', category: 'milestone', criteriaType: 'first_enrollment' as const, criteriaValue: 1, points: 20, isActive: true, orderIndex: 1 },
    { code: 'first_lesson', name: '初窥门径', description: '完成第一个课时', icon: 'book-open', category: 'learning', criteriaType: 'lessons_completed' as const, criteriaValue: 1, points: 10, isActive: true, orderIndex: 2 },
    { code: 'course_master', name: '课程大师', description: '完整完成一门课程的所有课时', icon: 'trophy', category: 'milestone', criteriaType: 'course_completed' as const, criteriaValue: 1, points: 50, isActive: true, orderIndex: 3 },
    { code: 'knowledge_seeker', name: '求知者', description: '累计完成 10 个课时', icon: 'graduation-cap', category: 'learning', criteriaType: 'lessons_completed' as const, criteriaValue: 10, points: 30, isActive: true, orderIndex: 4 },
    { code: 'knowledge_veteran', name: '资深学习者', description: '累计完成 50 个课时', icon: 'library', category: 'learning', criteriaType: 'lessons_completed' as const, criteriaValue: 50, points: 100, isActive: true, orderIndex: 5 },
    { code: 'week_streak', name: '坚持一周', description: '连续 7 天保持学习', icon: 'flame', category: 'streak', criteriaType: 'streak_days' as const, criteriaValue: 7, points: 40, isActive: true, orderIndex: 6 },
    { code: 'month_streak', name: '学习达人', description: '连续 30 天保持学习', icon: 'zap', category: 'streak', criteriaType: 'streak_days' as const, criteriaValue: 30, points: 150, isActive: true, orderIndex: 7 },
    { code: 'practice_beginner', name: '动手实践', description: '完成第一个实践项目', icon: 'wrench', category: 'milestone', criteriaType: 'practice_completed' as const, criteriaValue: 1, points: 30, isActive: true, orderIndex: 8 },
    { code: 'points_100', name: '积分破百', description: '累计获得 100 积分', icon: 'star', category: 'milestone', criteriaType: 'points_reached' as const, criteriaValue: 100, points: 0, isActive: true, orderIndex: 9 },
    { code: 'points_500', name: '积分达人', description: '累计获得 500 积分', icon: 'crown', category: 'milestone', criteriaType: 'points_reached' as const, criteriaValue: 500, points: 0, isActive: true, orderIndex: 10 },
  ];
  for (const badge of badges) {
    await prisma.badge.upsert({ where: { code: badge.code }, update: badge, create: badge });
  }

  // Create sample courses
  const courseInputs = [
    {
      title: '数字机密：安全基础',
      description: '好奇密码是如何工作的吗？学习如何在线保护你的数据安全。',
      learningPoints: JSON.stringify(['理解公钥与私钥加密机制', '掌握密码管理器的使用与双因素认证', '识别网络钓鱼与社会工程学攻击', '基础的网络流量分析与隐私保护']),
      instructor: 'Alice 博士',
      level: CourseLevel.Beginner,
      duration: '45 分钟',
      thumbnail: 'data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A//www.w3.org/2000/svg%27%20width%3D%27800%27%20height%3D%27400%27%3E%3Crect%20width%3D%27800%27%20height%3D%27400%27%20fill%3D%27%23171717%27/%3E%3Crect%20x%3D%2724%27%20y%3D%2724%27%20width%3D%27752%27%20height%3D%27352%27%20fill%3D%27none%27%20stroke%3D%27%23F5F4F0%27%20stroke-width%3D%272%27/%3E%3Ctext%20x%3D%2748%27%20y%3D%27208%27%20font-family%3D%27monospace%27%20font-size%3D%2728%27%20fill%3D%27%23F5F4F0%27%20letter-spacing%3D%278%27%3ESECONDPLANET%3C/text%3E%3Ctext%20x%3D%2748%27%20y%3D%27244%27%20font-family%3D%27monospace%27%20font-size%3D%2714%27%20fill%3D%27%23A8A6A0%27%20letter-spacing%3D%274%27%3ECOURSE%20COVER%20%C2%B7%20SEC%3C/text%3E%3C/svg%3E',
      tags: JSON.stringify(['安全', '适合所有人']),
      costType: CostType.free,
      price: 0,
      status: CourseStatus.published,
      chapters: {
        create: [
          {
            title: '第一章：安全基础',
            description: '了解基本安全概念',
            orderIndex: 0,
            lessons: {
              create: [
                {
                  title: '1.1 为什么安全很重要',
                  description: '介绍数字安全的重要性',
                  videoUrl: 'https://www.youtube.com/embed/36YgDDJ7Xsc',
                  orderIndex: 0,
                  isPreview: true,
                  resources: {
                    create: [
                      ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    {
      title: '全民 AI',
      description: '揭开人工智能的神秘面纱。',
      learningPoints: JSON.stringify(['大型语言模型 (LLM) 的基本原理', '提示词工程 (Prompt Engineering) 入门', 'AI 在创意写作与图像生成中的应用', '人工智能的局限性与偏见']),
      instructor: '陈思远',
      level: CourseLevel.Beginner,
      duration: '60 分钟',
      thumbnail: 'data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A//www.w3.org/2000/svg%27%20width%3D%27800%27%20height%3D%27400%27%3E%3Crect%20width%3D%27800%27%20height%3D%27400%27%20fill%3D%27%23262626%27/%3E%3Crect%20x%3D%2724%27%20y%3D%2724%27%20width%3D%27752%27%20height%3D%27352%27%20fill%3D%27none%27%20stroke%3D%27%23F5F4F0%27%20stroke-width%3D%272%27/%3E%3Ctext%20x%3D%2748%27%20y%3D%27208%27%20font-family%3D%27monospace%27%20font-size%3D%2728%27%20fill%3D%27%23F5F4F0%27%20letter-spacing%3D%278%27%3ESECONDPLANET%3C/text%3E%3Ctext%20x%3D%2748%27%20y%3D%27244%27%20font-family%3D%27monospace%27%20font-size%3D%2714%27%20fill%3D%27%23A8A6A0%27%20letter-spacing%3D%274%27%3ECOURSE%20COVER%20%C2%B7%20AI-EASY%3C/text%3E%3C/svg%3E',
      tags: JSON.stringify(['AI', '概念', '未来']),
      costType: CostType.free,
      price: 0,
      status: CourseStatus.published,
      chapters: {
        create: [
          {
            title: '第 1 章：AI 是什么',
            description: '从图灵测试到现代大模型',
            orderIndex: 0,
            lessons: {
              create: [
                {
                  title: '1.1 智能的定义与图灵测试',
                  description: '什么是"智能"？',
                  videoUrl: 'https://www.youtube.com/embed/aircAruvnKk',
                  videoDuration: 1200,
                  orderIndex: 0,
                  isPreview: true,
                  resources: {
                    create: [
                      { title: '推荐阅读：AI 简史', url: 'https://github.com/SecondPlanet', type: 'pdf' as const },
                      { title: '相关论文集合', url: 'https://github.com/SecondPlanet', type: 'link' as const },
                    ],
                  },
                },
                {
                  title: '1.2 大语言模型是如何工作的',
                  description: 'Transformer 与注意力机制',
                  videoUrl: 'https://www.youtube.com/embed/aircAruvnKk',
                  videoDuration: 1500,
                  orderIndex: 1,
                  isPreview: false,
                  resources: {
                    create: [
                      { title: 'Transformer 架构图解', url: 'https://github.com/SecondPlanet', type: 'pdf' as const },
                    ],
                  },
                },
              ],
            },
          },
          {
            title: '第 2 章：动手玩 AI',
            description: '从提示词开始',
            orderIndex: 1,
            lessons: {
              create: [
                {
                  title: '2.1 提示词工程基础',
                  description: '如何与 AI 对话',
                  videoUrl: 'https://www.youtube.com/embed/aircAruvnKk',
                  videoDuration: 1100,
                  orderIndex: 0,
                  isPreview: false,
                  resources: {
                    create: [
                      { title: '提示词模板库', url: 'https://github.com/SecondPlanet', type: 'pdf' as const },
                      { title: '示例代码仓库', url: 'https://github.com/SecondPlanet', type: 'code' as const },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    {
      title: '构建你的第一个网站',
      description: '在互联网上创造属于你的一角。',
      learningPoints: JSON.stringify(['HTML5 语义化标签结构', 'CSS3 布局与 Flexbox', '响应式设计基础 (Mobile First)', '使用 Git 进行版本控制与部署']),
      instructor: '李奕辰',
      level: CourseLevel.Beginner,
      duration: '45 分钟',
      thumbnail: 'data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A//www.w3.org/2000/svg%27%20width%3D%27800%27%20height%3D%27400%27%3E%3Crect%20width%3D%27800%27%20height%3D%27400%27%20fill%3D%27%23171717%27/%3E%3Crect%20x%3D%2724%27%20y%3D%2724%27%20width%3D%27752%27%20height%3D%27352%27%20fill%3D%27none%27%20stroke%3D%27%23F5F4F0%27%20stroke-width%3D%272%27/%3E%3Ctext%20x%3D%2748%27%20y%3D%27208%27%20font-family%3D%27monospace%27%20font-size%3D%2728%27%20fill%3D%27%23F5F4F0%27%20letter-spacing%3D%278%27%3ESECONDPLANET%3C/text%3E%3Ctext%20x%3D%2748%27%20y%3D%27244%27%20font-family%3D%27monospace%27%20font-size%3D%2714%27%20fill%3D%27%23A8A6A0%27%20letter-spacing%3D%274%27%3ECOURSE%20COVER%20%C2%B7%20WEB%3C/text%3E%3C/svg%3E',
      tags: JSON.stringify(['创意', '设计', 'Web']),
      costType: CostType.paid,
      price: 49.99,
      status: CourseStatus.published,
      chapters: {
        create: [
          {
            title: '第 1 章：HTML 入门',
            orderIndex: 0,
            lessons: {
              create: [
                {
                  title: '1.1 你的第一个网页',
                  description: 'Hello, World!',
                  videoUrl: 'https://www.youtube.com/embed/HD13eqQW3as',
                  videoDuration: 900,
                  orderIndex: 0,
                  isPreview: true,
                  resources: {
                    create: [
                      { title: 'HTML 速查表', url: 'https://github.com/SecondPlanet', type: 'pdf' as const },
                    ],
                  },
                },
              ],
            },
          },
          {
            title: '第 2 章：CSS 美化',
            orderIndex: 1,
            lessons: {
              create: [
                {
                  title: '2.1 选择器与盒模型',
                  videoUrl: 'https://www.youtube.com/embed/HD13eqQW3as',
                  videoDuration: 1300,
                  orderIndex: 0,
                  isPreview: false,
                  resources: {
                    create: [
                      { title: '示例 CSS 代码', url: 'https://github.com/SecondPlanet', type: 'code' as const },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    {
      title: 'Python：友好的编程语言',
      description: '用 Python 开启你的编程之旅。',
      learningPoints: JSON.stringify(['Python 基础语法与变量', '控制流：循环与条件判断', '函数式编程初步', '使用第三方库处理文件与网络请求']),
      instructor: '周子墨',
      level: CourseLevel.Beginner,
      duration: '90 分钟',
      thumbnail: 'data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A//www.w3.org/2000/svg%27%20width%3D%27800%27%20height%3D%27400%27%3E%3Crect%20width%3D%27800%27%20height%3D%27400%27%20fill%3D%27%232C2A26%27/%3E%3Crect%20x%3D%2724%27%20y%3D%2724%27%20width%3D%27752%27%20height%3D%27352%27%20fill%3D%27none%27%20stroke%3D%27%23F5F4F0%27%20stroke-width%3D%272%27/%3E%3Ctext%20x%3D%2748%27%20y%3D%27208%27%20font-family%3D%27monospace%27%20font-size%3D%2728%27%20fill%3D%27%23F5F4F0%27%20letter-spacing%3D%278%27%3ESECONDPLANET%3C/text%3E%3Ctext%20x%3D%2748%27%20y%3D%27244%27%20font-family%3D%27monospace%27%20font-size%3D%2714%27%20fill%3D%27%23A8A6A0%27%20letter-spacing%3D%274%27%3ECOURSE%20COVER%20%C2%B7%20PYTHON%3C/text%3E%3C/svg%3E',
      tags: JSON.stringify(['编程', 'Python', '逻辑']),
      costType: CostType.paid,
      price: 59.99,
      status: CourseStatus.published,
      chapters: {
        create: [
          {
            title: '第 1 章：基础语法',
            orderIndex: 0,
            lessons: {
              create: [
                {
                  title: '1.1 变量与数据类型',
                  videoUrl: 'https://www.youtube.com/embed/r-uOLxNrNk8',
                  videoDuration: 1500,
                  orderIndex: 0,
                  isPreview: true,
                  resources: {
                    create: [
                      { title: 'Python 语法速查', url: 'https://github.com/SecondPlanet', type: 'pdf' as const },
                      { title: '示例代码', url: 'https://github.com/SecondPlanet', type: 'code' as const },
                    ],
                  },
                },
                {
                  title: '1.2 控制流',
                  videoUrl: 'https://www.youtube.com/embed/r-uOLxNrNk8',
                  videoDuration: 1700,
                  orderIndex: 1,
                  isPreview: false,
                  resources: {
                    create: [
                      { title: '课后习题', url: 'https://github.com/SecondPlanet', type: 'pdf' as const },
                    ],
                  },
                },
              ],
            },
          },
          {
            title: '第 2 章：函数与模块',
            orderIndex: 1,
            lessons: {
              create: [
                {
                  title: '2.1 函数基础',
                  videoUrl: 'https://www.youtube.com/embed/r-uOLxNrNk8',
                  videoDuration: 1400,
                  orderIndex: 0,
                  isPreview: false,
                  resources: {
                    create: [
                      { title: '函数练习集', url: 'https://github.com/SecondPlanet', type: 'code' as const },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    {
      title: '白帽黑客：数字防御',
      description: '通过了解黑客的思维方式来保护自己。',
      learningPoints: JSON.stringify(['Linux 命令行基础', '常见 Web 漏洞 (SQL 注入, XSS)', '网络嗅探与分析', '道德黑客的法律边界']),
      instructor: '赵启航',
      level: CourseLevel.Intermediate,
      duration: '55 分钟',
      thumbnail: 'data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A//www.w3.org/2000/svg%27%20width%3D%27800%27%20height%3D%27400%27%3E%3Crect%20width%3D%27800%27%20height%3D%27400%27%20fill%3D%27%23171717%27/%3E%3Crect%20x%3D%2724%27%20y%3D%2724%27%20width%3D%27752%27%20height%3D%27352%27%20fill%3D%27none%27%20stroke%3D%27%23F5F4F0%27%20stroke-width%3D%272%27/%3E%3Ctext%20x%3D%2748%27%20y%3D%27208%27%20font-family%3D%27monospace%27%20font-size%3D%2728%27%20fill%3D%27%23F5F4F0%27%20letter-spacing%3D%278%27%3ESECONDPLANET%3C/text%3E%3Ctext%20x%3D%2748%27%20y%3D%27244%27%20font-family%3D%27monospace%27%20font-size%3D%2714%27%20fill%3D%27%23A8A6A0%27%20letter-spacing%3D%274%27%3ECOURSE%20COVER%20%C2%B7%20HACK%3C/text%3E%3C/svg%3E',
      tags: JSON.stringify(['安全', '防御']),
      costType: CostType.paid,
      price: 79.99,
      status: CourseStatus.published,
      chapters: {
        create: [
          {
            title: '第 1 章：Linux 命令行',
            orderIndex: 0,
            lessons: {
              create: [
                {
                  title: '1.1 终端入门',
                  videoUrl: 'https://www.youtube.com/embed/IVquJ3NS81Q',
                  videoDuration: 1300,
                  orderIndex: 0,
                  isPreview: true,
                  resources: {
                    create: [
                      { title: '常用命令速查', url: 'https://github.com/SecondPlanet', type: 'pdf' as const },
                    ],
                  },
                },
              ],
            },
          },
          {
            title: '第 2 章：常见 Web 漏洞',
            orderIndex: 1,
            lessons: {
              create: [
                {
                  title: '2.1 SQL 注入与防御',
                  videoUrl: 'https://www.youtube.com/embed/IVquJ3NS81Q',
                  videoDuration: 1500,
                  orderIndex: 0,
                  isPreview: false,
                  resources: {
                    create: [
                      { title: '漏洞演示代码', url: 'https://github.com/SecondPlanet', type: 'code' as const },
                      { title: 'OWASP 漏洞清单', url: 'https://owasp.org/www-project-top-ten/', type: 'link' as const },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    {
      title: '云图：理解云计算',
      description: '你的照片到底存哪儿了？了解驱动现代世界的全球计算机网络。',
      learningPoints: JSON.stringify(['IaaS, PaaS, SaaS 的区别', '虚拟化与容器技术 (Docker 简介)', '无服务器架构 (Serverless)', '云端数据库与存储']),
      instructor: '林晓峰',
      level: CourseLevel.Beginner,
      duration: '30 分钟',
      thumbnail: makeCoverSvg('CLOUD', '云图：理解云计算', '#0B4F6C', '#4FD1A5'),
      tags: JSON.stringify(['基础设施', '概念']),
      costType: CostType.free,
      price: 0,
      status: CourseStatus.published,
      chapters: {
        create: [
          {
            title: '第 1 章：云的三种形态',
            orderIndex: 0,
            lessons: {
              create: [
                {
                  title: '1.1 IaaS / PaaS / SaaS',
                  videoUrl: 'https://www.youtube.com/embed/aK4N1-CJkVc',
                  videoDuration: 900,
                  orderIndex: 0,
                  isPreview: true,
                  resources: {
                    create: [
                      { title: '云服务对比表', url: 'https://github.com/SecondPlanet', type: 'pdf' as const },
                    ],
                  },
                },
              ],
            },
          },
          {
            title: '第 2 章：容器与编排',
            orderIndex: 1,
            lessons: {
              create: [
                {
                  title: '2.1 Docker 简介',
                  videoUrl: 'https://www.youtube.com/embed/aK4N1-CJkVc',
                  videoDuration: 1100,
                  orderIndex: 0,
                  isPreview: false,
                  resources: {
                    create: [
                      { title: 'Docker 命令清单', url: 'https://github.com/SecondPlanet', type: 'pdf' as const },
                      { title: '示例 Dockerfile', url: 'https://github.com/SecondPlanet', type: 'code' as const },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    {
      title: 'AI Agent 工程实战：从 ReAct 到 MCP 工具编排',
      description: '从零构建能自主规划、调用外部工具并具备错误恢复能力的生产级智能体。',
      learningPoints: JSON.stringify(['ReAct 决策回路与 Function Calling 原理', 'MCP (Model Context Protocol) 标准化工具接入', '多步任务状态管理、记忆机制与护栏设计', 'Agent 端到端评测与线上可观测性']),
      instructor: 'Neo',
      level: CourseLevel.Beginner,
      duration: '6 周',
      thumbnail: makeCoverSvg('AGENT · MCP', 'AI Agent 工程实战', '#064E3B', '#4FD1A5'),
      tags: JSON.stringify(['Agent', 'MCP', 'LLM']),
      costType: CostType.free,
      price: 0,
      status: CourseStatus.published,
      chapters: {
        create: [
          {
            title: '第 1 章：智能体决策回路',
            description: '拆解 Agent 如何从对话走向行动',
            orderIndex: 0,
            lessons: {
              create: [
                {
                  title: '1.1 从 Prompt 到 ReAct 循环',
                  description: '用最小代码跑通 Thought-Action-Observation 闭环',
                  videoUrl: 'https://www.youtube.com/embed/aircAruvnKk',
                  videoDuration: 1500,
                  orderIndex: 0,
                  isPreview: true,
                  resources: {
                    create: [
                      { title: 'ReAct 最小实现源码', url: 'https://github.com/SecondPlanet', type: 'code' as const },
                    ],
                  },
                },
                {
                  title: '1.2 MCP 协议与工具 Schema 设计',
                  description: '一次封装，跨模型跨客户端复用工具能力',
                  videoUrl: 'https://www.youtube.com/embed/aircAruvnKk',
                  videoDuration: 1650,
                  orderIndex: 1,
                  isPreview: true,
                },
              ],
            },
          },
          {
            title: '第 2 章：记忆、恢复与评测闭环',
            orderIndex: 1,
            lessons: {
              create: [
                {
                  title: '2.1 防止工具死锁与参数幻觉',
                  videoUrl: 'https://www.youtube.com/embed/aircAruvnKk',
                  videoDuration: 1800,
                  orderIndex: 0,
                  isPreview: false,
                },
              ],
            },
          },
        ],
      },
    },
    {
      title: '企业级 RAG 知识库与混合检索系统',
      description: '攻克文档切分、BM25 + 向量混合召回、Rerank 重排与引用溯源评测。',
      learningPoints: JSON.stringify(['多格式长文档解析与语义 Chunking 策略', 'BM25 + 稠密向量混合检索架构', 'Cross-Encoder Rerank 与相关性调优', '自动化忠实度评测（RAGAS 实战）']),
      instructor: '陈思远',
      level: CourseLevel.Intermediate,
      duration: '5 周',
      thumbnail: makeCoverSvg('HYBRID RAG', '企业级 RAG 知识库', '#065F46', '#7CE8C3'),
      tags: JSON.stringify(['RAG', '检索', 'LLM']),
      costType: CostType.free,
      price: 0,
      status: CourseStatus.published,
      chapters: {
        create: [
          {
            title: '第 1 章：文档切片与向量索引直觉',
            orderIndex: 0,
            lessons: {
              create: [
                {
                  title: '1.1 为什么 80% 的 RAG 效果差在切片',
                  videoUrl: 'https://www.youtube.com/embed/aircAruvnKk',
                  videoDuration: 1400,
                  orderIndex: 0,
                  isPreview: true,
                  resources: {
                    create: [
                      { title: 'Chunking 对比实验集', url: 'https://github.com/SecondPlanet', type: 'code' as const },
                    ],
                  },
                },
              ],
            },
          },
          {
            title: '第 2 章：混合检索与重排序上线',
            orderIndex: 1,
            lessons: {
              create: [
                {
                  title: '2.1 RRF 融合排序与引用溯源',
                  videoUrl: 'https://www.youtube.com/embed/aircAruvnKk',
                  videoDuration: 1700,
                  orderIndex: 0,
                  isPreview: false,
                },
              ],
            },
          },
        ],
      },
    },
    {
      title: '开源大模型 LoRA 微调与 vLLM 高并发部署',
      description: '掌握什么时候该微调、如何构建高质量指令集，并在单卡完成训练与 vLLM 服务上线。',
      learningPoints: JSON.stringify(['指令数据集清洗与偏好对齐流程', 'LoRA / QLoRA 显存预算与超参实战', 'AWQ / FP8 量化压缩', 'vLLM Prefix Caching 与吞吐压测']),
      instructor: 'Alice 博士',
      level: CourseLevel.Advanced,
      duration: '6 周',
      thumbnail: makeCoverSvg('LORA · VLLM', '大模型微调与部署', '#0F3D3E', '#34D399'),
      tags: JSON.stringify(['微调', 'vLLM', '部署']),
      costType: CostType.paid,
      price: 199,
      status: CourseStatus.published,
      chapters: {
        create: [
          {
            title: '第 1 章：微调边界与数据工程',
            orderIndex: 0,
            lessons: {
              create: [
                {
                  title: '1.1 Prompt vs RAG vs 微调决策树',
                  videoUrl: 'https://www.youtube.com/embed/aircAruvnKk',
                  videoDuration: 1500,
                  orderIndex: 0,
                  isPreview: true,
                },
              ],
            },
          },
          {
            title: '第 2 章：vLLM 推理引擎高并发实战',
            orderIndex: 1,
            lessons: {
              create: [
                {
                  title: '2.1 Continuous Batching 与延迟优化',
                  videoUrl: 'https://www.youtube.com/embed/aircAruvnKk',
                  videoDuration: 1900,
                  orderIndex: 0,
                  isPreview: false,
                },
              ],
            },
          },
        ],
      },
    },
    {
      title: '多模态 AI 应用开发：视觉、语音与实时交互',
      description: '将图像理解、实时语音流式对话与结构化界面结合，打造次世代 AI 原生体验。',
      learningPoints: JSON.stringify(['视觉大模型 Prompt 与版面理解', 'WebSocket 低延迟双向语音交互', '多模态结构化输出与 UI 协同', '实时交互应用评测与成本控制']),
      instructor: '林晓峰',
      level: CourseLevel.Intermediate,
      duration: '4 周',
      thumbnail: makeCoverSvg('MULTIMODAL', '多模态 AI 应用开发', '#087A55', '#A7F3D0'),
      tags: JSON.stringify(['多模态', 'Agent', '实战']),
      costType: CostType.paid,
      price: 149,
      status: CourseStatus.published,
      chapters: {
        create: [
          {
            title: '第 1 章：视觉理解与结构化提取',
            orderIndex: 0,
            lessons: {
              create: [
                {
                  title: '1.1 多模态输入与结构化 Schema 约束',
                  videoUrl: 'https://www.youtube.com/embed/aK4N1-CJkVc',
                  videoDuration: 1350,
                  orderIndex: 0,
                  isPreview: true,
                },
              ],
            },
          },
        ],
      },
    },
  ];

  const courses = [];
  for (const data of courseInputs) {
    const course = await prisma.course.create({ data });
    courses.push(course);
  }

  // 同步把 Course.instructor 字符串落为 Instructor 记录 + 主讲师 link,
  // 否则 /instructors 公开页为空库而课程却挂着讲师名(报告 D04)
  {
    const { createHash } = await import('crypto');
    const slugify = (name: string) => {
      const ascii = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      return ascii ? ascii.slice(0, 40) : `i-${createHash('sha1').update(name).digest('hex').slice(0, 4)}`;
    };
    const seenSlugs = new Set<string>();
    for (const course of courses) {
      const name = (course.instructor ?? '').trim();
      if (!name) continue;
      let instructor = await prisma.instructor.findFirst({ where: { name: { equals: name } } });
      if (!instructor) {
        let slug = slugify(name);
        let suffix = 0;
        while (seenSlugs.has(slug) || await prisma.instructor.findUnique({ where: { slug } })) {
          suffix += 1;
          slug = `${slugify(name)}-${suffix}`;
        }
        seenSlugs.add(slug);
        instructor = await prisma.instructor.create({
          data: { slug, name, publishedAt: new Date(), orderIndex: 0 },
        });
      }
      await prisma.courseInstructorLink.create({
        data: { courseId: course.id, instructorId: instructor.id, role: 'instructor', isPrimary: true, orderIndex: 0 },
      });
    }
  }

  // Create sample nano degrees
  const degreeInputs = [
    {
      title: 'AI Agent 全栈工程师',
      description: '从 ReAct/MCP 工具编排、企业级 RAG 到微调推理部署的系统化工程路径。',
      learningPoints: JSON.stringify(['掌握 ReAct 与 MCP 工具协议并独立交付任务型 Agent', '构建生产可用混合检索 RAG 与自动化评测体系', '独立完成 LoRA 微调与 vLLM 高并发服务部署', '交付 3 个可公开演示的完整工程代表作']),
      price: 699,
      icon: 'bot',
      costType: CostType.free,
      status: CourseStatus.published,
    },
    {
      title: '数字安全卫士',
      description: '成为每个人都信赖的技术守护者。',
      learningPoints: JSON.stringify(['构建个人与企业的数字防御体系', '掌握基础渗透测试工具', '分析并响应网络安全事件', '获得 SecondPlanet 认证初级安全分析师资格']),
      price: 399,
      icon: 'shield',
      costType: CostType.paid,
      status: CourseStatus.published,
    },
    {
      title: '未来科技探索者',
      description: '从理解 AI 到编写你的第一行代码。',
      learningPoints: JSON.stringify(['熟练使用 Generative AI 工具提升效率', '掌握 Python 编程基础', '理解云计算与互联网基础设施', '培养计算思维与解决问题的能力']),
      price: 499,
      icon: 'sparkles',
      costType: CostType.paid,
      status: CourseStatus.published,
    },
  ];

  const degrees = [];
  for (const data of degreeInputs) {
    const degree = await prisma.nanoDegree.create({ data });
    degrees.push(degree);
  }

  // Link courses to degrees
  await prisma.degreeCourse.createMany({
    data: [
      { degreeId: degrees[0].id, courseId: courses[6].id, orderIndex: 0 },
      { degreeId: degrees[0].id, courseId: courses[7].id, orderIndex: 1 },
      { degreeId: degrees[0].id, courseId: courses[8].id, orderIndex: 2 },
      { degreeId: degrees[0].id, courseId: courses[9].id, orderIndex: 3 },
      { degreeId: degrees[1].id, courseId: courses[0].id, orderIndex: 0 },
      { degreeId: degrees[1].id, courseId: courses[4].id, orderIndex: 1 },
      { degreeId: degrees[2].id, courseId: courses[1].id, orderIndex: 0 },
      { degreeId: degrees[2].id, courseId: courses[3].id, orderIndex: 1 },
      { degreeId: degrees[2].id, courseId: courses[5].id, orderIndex: 2 },
    ],
  });

  console.log('Seeding hackathons...');

  const now = new Date();
  const addDays = (d: number) => new Date(now.getTime() + d * 24 * 60 * 60 * 1000);

  const agentHackathonFields = [
    { id: 'nickname', label: '姓名或昵称', type: 'text', required: true, placeholder: '例如：林深 / Alex', maxLength: 60 },
    { id: 'track', label: '参赛赛道', type: 'select', required: true, options: ['个人效率 Agent', 'RAG 知识库', '多模态交互', '开源工具链'] },
    { id: 'skills', label: '擅长技术栈', type: 'multiselect', required: true, options: ['Python', 'TypeScript', 'LangGraph / MCP', 'vLLM / PyTorch', '产品设计'] },
    { id: 'idea', label: '项目构想简述', type: 'textarea', required: true, maxLength: 500, placeholder: '简单描述你打算在 48 小时内构建的 Agent 应用' },
    { id: 'github', label: 'GitHub 或作品集链接', type: 'url', required: false, placeholder: 'https://github.com/yourname' },
  ];

  const quickHackathonFields = [
    { id: 'nickname', label: '姓名或昵称', type: 'text', required: true, placeholder: '你的参赛称呼', maxLength: 60 },
    { id: 'track', label: '方向选择', type: 'select', required: true, options: ['智能体工作流', '知识库应用', '垂直行业 Copilot'] },
    { id: 'idea', label: '计划交付内容', type: 'textarea', required: true, maxLength: 500, placeholder: '简述方案目标与亮点' },
  ];

  const hackathonsData = [
    {
      title: 'AI Agent 创意马拉松',
      tagline: '48 小时写一个能自主调用工具的 AI Agent，把你的想法直接推向生产！',
      description: '在 48 小时内，基于大模型与 MCP 工具能力构建一个能解决真实问题的 AI Agent。\n\n赛道包括：个人效率 Agent、RAG 知识库、多模态交互、开源工具链。',
      bannerUrl: '/images/hackathons/poster-agent.png',
      portraitBannerUrl: '/images/hackathons/poster-agent-portrait.png',
      registrationUrl: null,
      registrationLabel: null,
      registrationMode: RegistrationMode.internal,
      registrationFields: agentHackathonFields as unknown as Prisma.InputJsonValue,
      allowInvitations: true,
      inviteRewardEnabled: true,
      inviteRewardPoints: 50,
      inviteRewardMaxCount: 10,
      inviteRewardText: '每成功邀请 1 位好友报名即得 50 积分；累计邀请满 3 位可解锁社区限定周边与官方推荐展示名额。',
      status: HackathonStatus.upcoming,
      startDate: addDays(7),
      endDate: addDays(9),
      registerDeadline: addDays(6),
      submissionDeadline: addDays(9),
      minTeamSize: 2,
      maxTeamSize: 4,
      location: '线上',
      rules: '1. 所有核心代码需在比赛期间编写\n2. 允许使用开源框架、MCP 工具与主流大模型 API\n3. 最终提交需包含在线可体验 Demo 或 3 分钟演示视频与代码仓库链接',
      submissionRequirements: '可访问的作品 Demo 链接\n代码仓库链接（含 README）\n3 分钟以内演示视频\n作品说明',
      prizes: '优胜项目：获得云端算力额度支持、官方深度案例专访与社区首页推荐席位\n卓越技术奖：获得生态硬件开发套件及开源贡献者专属认证徽章\n优秀入围作品：获得 SecondPlanet 官方活动电子证书与社区纪念周边礼包',
    },
    {
      title: 'LLM 应用开发大赛',
      tagline: '不卷 PPT，拿真代码与开源大模型现场硬碰硬，算力全开！',
      description: '从 0 到 1 打造基于大语言模型的创新应用，展示你的工程与产品能力。',
      bannerUrl: '/images/hackathons/poster-llm.png',
      portraitBannerUrl: '/images/hackathons/poster-llm-portrait.png',
      registrationUrl: null,
      registrationLabel: null,
      registrationMode: RegistrationMode.internal,
      registrationFields: quickHackathonFields as unknown as Prisma.InputJsonValue,
      allowInvitations: true,
      inviteRewardEnabled: false,
      inviteRewardPoints: 0,
      status: HackathonStatus.active,
      startDate: addDays(-1),
      endDate: addDays(2),
      registerDeadline: addDays(2),
      submissionDeadline: addDays(2),
      minTeamSize: 1,
      maxTeamSize: 5,
      location: '北京 + 线上',
      rules: '1. 必须使用至少一种开源或托管 LLM\n2. 提交需包含可运行的 Demo\n3. 作品需为活动周期内完成的原创工程实现',
      submissionRequirements: '线上可访问的 Demo\n代码仓库或技术方案\n使用的模型与数据说明\n产品演示视频',
      prizes: '年度最佳实践：提供全栈产品孵化资源对接、云端算力资助及年度峰会展示机会\n创新应用奖：获得主流大模型 API 额度包、社区精选专栏报道\n最佳工程实现：授予开源工程实践认证证书与开发者周边礼品',
    },
    {
      title: '多模态 Hackathon',
      tagline: '让代码看见世界、听懂声音——用视觉与语音重塑下一代交互！',
      description: '探索文本、图像、音频与视频的跨模态 AI 能力，创造下一代多模态体验。',
      bannerUrl: '/images/hackathons/poster-multimodal.png',
      portraitBannerUrl: '/images/hackathons/poster-multimodal-portrait.png',
      registrationUrl: 'https://github.com/SecondPlanet',
      status: HackathonStatus.finished,
      startDate: addDays(-5),
      endDate: addDays(-2),
      registerDeadline: addDays(-6),
      submissionDeadline: addDays(-2),
      minTeamSize: 2,
      maxTeamSize: 3,
      location: '上海',
      rules: '1. 作品需体现至少两种模态的融合\n2. 提交 3 分钟演示视频\n3. 允许使用预训练模型',
      submissionRequirements: '多模态作品 Demo\n代码仓库链接\n3 分钟演示视频\n技术架构说明',
      prizes: '最佳多模态体验：获得媒体联合推广、GPU 算力补贴与创意硬件奖品\n跨模态突破奖：获得官方开源案例收录与高阶课程学习通兑券\n完成奖：所有按期提交完整作品的选手均可获得参赛数字证书',
    },
    {
      title: '开源模型微调挑战',
      tagline: '单卡 LoRA 榨干开源大模型潜能，谁能跑出最强垂直场景效果？',
      description: '使用公开数据集对开源大模型进行微调，在指定评测任务上取得最好效果。',
      bannerUrl: '/images/hackathons/poster-finetune.png',
      portraitBannerUrl: '/images/hackathons/poster-finetune-portrait.png',
      registrationUrl: 'https://github.com/SecondPlanet',
      status: HackathonStatus.finished,
      startDate: addDays(-45),
      endDate: addDays(-30),
      registerDeadline: addDays(-46),
      submissionDeadline: addDays(-30),
      minTeamSize: 1,
      maxTeamSize: 3,
      location: '线上',
      rules: '1. 模型需基于开源许可\n2. 提交训练代码与模型权重\n3. 在公开验证集上提交可复现的评测结果',
      submissionRequirements: '训练代码与配置\n模型权重或模型地址\n评测结果\n复现说明',
      prizes: '开源先锋榜：提供高性能训练集群机时支持、模型托管首页加推与官方技术博客专栏\n最佳复现实践：获得数据与微调工具链赞助额度及资深架构师闭门交流席位\n完赛权益：授予模型工程实践电子证书与社区贡献徽章',
    },
    {
      title: 'RAG 系统构建赛',
      tagline: '把百万文档变成毫秒级问答引擎，硬核检索架构师的 72 小时对决！',
      description: '为企业知识库场景构建高效、准确的 RAG（检索增强生成）系统。',
      bannerUrl: '/images/hackathons/poster-rag.png',
      portraitBannerUrl: '/images/hackathons/poster-rag-portrait.png',
      registrationUrl: null,
      registrationLabel: null,
      registrationMode: RegistrationMode.internal,
      registrationFields: quickHackathonFields as unknown as Prisma.InputJsonValue,
      allowInvitations: true,
      inviteRewardEnabled: true,
      inviteRewardPoints: 50,
      inviteRewardMaxCount: 10,
      inviteRewardText: '每成功邀请 1 位好友报名即得 50 积分；累计邀请满 3 位可解锁社区限定周边与官方推荐展示名额。',
      status: HackathonStatus.upcoming,
      startDate: addDays(14),
      endDate: addDays(16),
      registerDeadline: addDays(13),
      submissionDeadline: addDays(16),
      minTeamSize: 2,
      maxTeamSize: 5,
      location: '深圳',
      rules: '1. 使用指定评测数据集\n2. 允许使用任意向量数据库与重排模型\n3. 需提交技术方案文档',
      submissionRequirements: '可运行的 RAG Demo\n代码仓库链接\n技术方案文档\n评测结果与成本说明',
      prizes: '最佳企业级方案：获得云端向量数据库与推理算力支持、行业沙龙分享机会及首页展示\n检索工程优胜：获得大模型工程实战全套课程兑换资格与开发者硬件外设\n完赛纪念：每位按时提交可运行系统的参赛者均可获得活动纪念徽章与电子证书',
    },
    {
      title: 'AI 教育工具创新赛',
      tagline: '用 AI 重新发明学习方式，让每个孩子都拥有专属超级导师！',
      description: '设计面向 K12 或职场学习的 AI 教育工具，让知识传递更高效。',
      bannerUrl: '/images/hackathons/poster-edu.png',
      portraitBannerUrl: '/images/hackathons/poster-edu-portrait.png',
      registrationUrl: 'https://github.com/SecondPlanet',
      status: HackathonStatus.cancelled,
      startDate: addDays(21),
      endDate: addDays(23),
      registerDeadline: addDays(14),
      submissionDeadline: addDays(23),
      minTeamSize: 1,
      maxTeamSize: 4,
      location: '线上',
      rules: '1. 作品需有明确的教育场景\n2. 提交原型与教学设计说明\n3. 允许个人独立完成',
      submissionRequirements: '产品原型或 Demo\n教学设计说明\n代码仓库或交付物\n3 分钟演示视频',
      prizes: '最佳教育创新：获得教育科技生态扶持包、云端算力额度及试点学校推广资源\n最具潜力产品：获得官方课程通行证、深度报道与开发者大会门票',
    },
  ];

  for (const h of hackathonsData) {
    const hackathon = await prisma.hackathon.create({
      data: {
        ...h,
        organizerId: admin.id,
        announcements: {
          create: [
            { title: '比赛正式启动', content: '欢迎大家报名参赛！', isPinned: true },
            { title: '常见问题 FAQ', content: '请查看活动说明了解报名、作品提交等规则。', isPinned: false },
          ],
        },
      },
    });

    if (h.status === HackathonStatus.active) {
      await prisma.hackathonRegistration.create({
        data: {
          hackathonId: hackathon.id,
          userId: student.id,
          status: RegistrationStatus.registered,
          reviewStatus: ReviewStatus.approved,
          reviewedById: admin.id,
          reviewedAt: new Date(),
          reviewNote: '初审通过，祝比赛顺利！',
          formSnapshot: h.registrationFields ?? undefined,
          answers: {
            nickname: '测试学员',
            track: '智能体工作流',
            idea: '构建支持自动调试与引用溯源的开发助手工作流。',
          } as Prisma.InputJsonValue,
        },
      });
    }

    if (
      h.status === HackathonStatus.active ||
      h.status === HackathonStatus.finished
    ) {
      const team = await prisma.team.create({
        data: {
          hackathonId: hackathon.id,
          name: `${h.title} 先锋队`,
          slogan: '用 AI 改变世界',
          captainId: student.id,
          members: {
            create: [{ userId: student.id, role: TeamRole.captain }],
          },
        },
      });

      await prisma.submission.create({
        data: {
          hackathonId: hackathon.id,
          teamId: team.id,
          userId: student.id,
          title: `${h.title} 作品示例`,
          description: '这是一个示例作品，用于展示提交格式。',
          demoUrl: 'https://github.com/SecondPlanet',
          repoUrl: 'https://github.com/SecondPlanet',
          status: h.status === HackathonStatus.finished ? SubmissionStatus.winner : SubmissionStatus.submitted,
          submittedAt: h.endDate,
          score: h.status === HackathonStatus.finished ? 92.5 : null,
          feedback: h.status === HackathonStatus.finished ? '创意出色，技术实现完整。' : null,
        },
      });
    }
  }

  console.log('✅ Seed completed');
  console.log(`Admin: ${admin.email}`);
  console.log(`Student: ${student.email}`);
  console.log(`Courses: ${courses.length}`);
  console.log(`Degrees: ${degrees.length}`);
  console.log(`Hackathons: ${hackathonsData.length}`);
}

export async function closeSeedConnection() {
  await prisma.$disconnect();
}

if (require.main === module) {
  seed()
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(closeSeedConnection);
}
