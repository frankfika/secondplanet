/**
 * cms-content.mapper.ts — CMS admin 写路径的「DTO → Prisma data」显式映射
 *
 * 为什么需要 (P1-2 2026-11-27):
 *   以前 controller 把整个 DTO (`dto as never`) 原样塞进 prisma.create/update。
 *   DTO 只要声明了表里没有的列 (Industry.desc / Testimonial.role / TopNavItem.key ...),
 *   客户端一发送就是 Prisma "Unknown argument" → 500。
 *
 * 约定:
 *   - 本模块的 DTO 字段名 == Prisma 列名 (契约修复后), 所以 data 的 key 就是
 *     被消费的 DTO 属性名; DTO 上多出来的属性 = 未映射字段 → 一律丢弃 + warn 日志。
 *   - undefined 不写进 data: create 走 DB default, update 不会把已有值覆盖成 null。
 */
import { Prisma } from '@prisma/client';

export interface MappedPrismaData<TData> {
  data: TData;
  /** DTO 上出现但没有对应表列、已被丢弃的字段 */
  dropped: string[];
}

/**
 * 用显式映射把 DTO 转成 Prisma data, 并回报被丢弃的字段。
 *
 * @param dto   客户端传来的 DTO 实例
 * @param build 显式映射: 只挑表里真实存在的列, 返回值直接作为 prisma data
 */
export function mapDtoToPrismaData<TDto extends object, TData extends object>(
  dto: TDto,
  build: (dto: TDto) => TData,
): MappedPrismaData<TData> {
  const data = build(dto);
  const mapped = new Set(Object.keys(data));
  const dropped = Object.keys(dto).filter((key) => !mapped.has(key));
  return { data, dropped };
}

/**
 * 可选 Json 列 (methodology / config):
 *   undefined → 不写 (走 DB default) ; null / '' → SQL NULL ; 其余原样写入
 */
export function toOptionalJson(
  value: unknown,
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return Prisma.DbNull;
  return value as Prisma.InputJsonValue;
}

/**
 * 必填 Json 列 (footer_columns.links / enterprise_methods.bullets):
 *   undefined / null / '' → 空数组 (否则 Prisma 报 "Argument ... is missing" → 500)
 */
export function toRequiredJsonArray(value: unknown): Prisma.InputJsonValue {
  if (value === undefined || value === null || value === '') return [];
  return value as Prisma.InputJsonValue;
}
