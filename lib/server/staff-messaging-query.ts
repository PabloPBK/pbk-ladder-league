export function verify<T>(result: { data: T; error: { code: string } | null }): T {
  if (result.error) throw new Error("Staff messaging query failed (" + result.error.code + ").");
  return result.data;
}
