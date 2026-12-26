export const registrationPasswordRules = [
  { label: "Ít nhất 8 ký tự", test: (s: string) => Array.from(s).length >= 8 },
  { label: "Chữ hoa", test: (s: string) => /\p{Lu}/u.test(s) },
  { label: "Chữ thường", test: (s: string) => /\p{Ll}/u.test(s) },
  { label: "Chữ số", test: (s: string) => /[0-9]/.test(s) },
  { label: "Ký tự đặc biệt", test: (s: string) => /[\p{P}\p{S}]/u.test(s) },
];

export function registrationPasswordError(password: string) {
  // bcrypt only uses the first 72 bytes.
  if (new TextEncoder().encode(password).length > 72) return "Mật khẩu vượt quá 72 byte. Vui lòng rút ngắn mật khẩu.";
  const missing = registrationPasswordRules.filter(rule => !rule.test(password));
  return missing.length ? "Mật khẩu cần có " + missing.map(rule => rule.label.toLowerCase()).join(", ") + "." : "";
}
