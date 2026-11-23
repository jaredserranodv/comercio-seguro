import { BadRequestException } from "@nestjs/common";
import isEmail from "validator/lib/isEmail";

export function validate(
  action: string,
  body: unknown,
): Record<string, string> {
  const fields =
    action === "register"
      ? ["name", "email", "password"]
      : action === "login"
        ? ["email", "password"]
        : ["refreshToken"];
  const fail = () => {
    throw new BadRequestException("Datos inválidos");
  };
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail();
  const input = body as Record<string, unknown>;
  if (
    Object.keys(input).length !== fields.length ||
    Object.keys(input).some((k) => !fields.includes(k))
  )
    return fail();
  const data: Record<string, string> = {};
  for (const field of fields) {
    if (typeof input[field] !== "string") return fail();
    data[field] = input[field] as string;
  }
  if ("email" in data) {
    data.email = data.email.trim().toLowerCase();
    if (
      data.email.length > 254 ||
      !/^[\x21-\x7e]+$/.test(data.email) ||
      !isEmail(data.email, { allow_utf8_local_part: false })
    )
      return fail();
    if (
      Array.from(data.password).length < 12 ||
      Array.from(data.password).length > 128 ||
      Buffer.byteLength(data.password) > 512
    )
      return fail();
  }
  if ("name" in data) {
    data.name = data.name.trim();
    if (!data.name || Array.from(data.name).length > 100) return fail();
  }
  if ("refreshToken" in data && !/^[A-Za-z0-9_-]{43}$/.test(data.refreshToken))
    return fail();
  return data;
}
