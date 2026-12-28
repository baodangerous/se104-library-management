import { registrationPasswordError } from "@se104/library-shared/lib/registrationPassword";
import { PasswordRequirements } from "../../components/ui/PasswordRequirements";
import * as React from "react";
import { ArrowLeft, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { UitLogo } from "../../components/ui/uit-logo";
import { authService } from "../../services/authService";
import type { AuthUser } from "../../types/library";

interface GoogleCredentialResponse {
  credential: string;
}
interface GoogleIdentityApi {
  accounts: {
    id: {
      initialize(options: {
        client_id: string;
        callback: (response: GoogleCredentialResponse) => void;
      }): void;
      renderButton(parent: HTMLElement, options: Record<string, string>): void;
    };
  };
}
declare global {
  interface Window {
    google?: GoogleIdentityApi;
  }
}

let initializedGoogleClientId: string | null = null;

interface LoginPageProps {
  onLoginSuccess: (user: AuthUser) => void;
  onBack: () => void;
}

export function LoginPage({ onLoginSuccess, onBack }: LoginPageProps) {
  const activationToken = new URLSearchParams(
    window.location.hash.split("?")[1] || "",
  ).get("activateToken");
  const returningToBook = new URLSearchParams(
    window.location.hash.split("?")[1],
  ).has("book");
  const [formMode, setFormMode] = React.useState<
    "login" | "register" | "forgot" | "reset"
  >(() => {
    if (typeof window === "undefined") return "login";
    return activationToken ||
      new URLSearchParams(window.location.hash.split("?")[1] || "").has(
        "resetToken",
      )
      ? "reset"
      : "login";
  });
  const [resetToken] = React.useState(() =>
    typeof window === "undefined"
      ? ""
      : new URLSearchParams(window.location.hash.split("?")[1] || "").get(
          "resetToken",
        ) || "",
  );
  const [verifyToken] = React.useState(() =>
    typeof window === "undefined"
      ? ""
      : new URLSearchParams(window.location.hash.split("?")[1] || "").get(
          "verifyToken",
        ) || "",
  );
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const settingPassword =
    formMode === "register" || (formMode === "reset" && !activationToken);
  const [remember, setRemember] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const googleButtonRef = React.useRef<HTMLDivElement>(null);
  const googleCallbackRef = React.useRef<(credential: string) => void>(
    undefined!,
  );
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
  googleCallbackRef.current = async (credential) => {
    setLoading(true);
    try {
      const user = await authService.loginWithGoogle(credential, remember);
      if (!returningToBook) toast.success(`Xin chào, ${user.HoTen}!`);
      onLoginSuccess(user);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Đăng nhập Google thất bại.",
      );
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    if (!verifyToken) return;
    let active = true;
    const timer = window.setTimeout(() => {
      authService
        .verifyRegistration(verifyToken)
        .then((result) => {
          if (!active) return;
          toast.success(result.message);
          setFormMode("login");
          window.history.replaceState(
            null,
            "",
            `${window.location.pathname}#/login`,
          );
        })
        .catch((error: unknown) => {
          if (active)
            toast.error(
              error instanceof Error
                ? error.message
                : "Không thể xác nhận email.",
            );
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [verifyToken]);

  React.useEffect(() => {
    if (!googleClientId || !googleButtonRef.current) return;
    const host = googleButtonRef.current;
    let cancelled = false;
    let interval: ReturnType<typeof setInterval> | undefined;
    const renderButton = () => {
      if (cancelled || !window.google || !host.isConnected) return false;
      host.replaceChildren();
      if (initializedGoogleClientId !== googleClientId) {
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: ({ credential }) => googleCallbackRef.current(credential),
        });
        initializedGoogleClientId = googleClientId;
      }
      window.google.accounts.id.renderButton(host, {
        type: "standard",
        theme: "outline",
        size: "large",
        text: "continue_with",
        shape: "rectangular",
        width: String(
          Math.min(400, Math.max(260, Math.floor(host.clientWidth))),
        ),
      });
      return true;
    };
    if (!renderButton()) {
      interval = setInterval(() => {
        if (renderButton() && interval) clearInterval(interval);
      }, 100);
    }
    return () => {
      cancelled = true;
      if (interval) clearInterval(interval);
    };
  }, [googleClientId]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    try {
      if (settingPassword) {
        const error = registrationPasswordError(password);
        if (error) throw new Error(error);
        if (password !== confirmPassword)
          throw new Error("Mật khẩu xác nhận không khớp.");
      }
      if (formMode === "forgot") {
        const result = await authService.requestPasswordReset(email.trim());
        toast.success(result.message);
        setFormMode("login");
      } else if (formMode === "reset") {
        if (activationToken) {
          try {
            await authService.activate(activationToken);
          } catch (error) {
            if (
              error instanceof Error &&
              error.message === "Invalid or expired activation link."
            ) {
              throw new Error(
                "Liên kết kích hoạt không hợp lệ hoặc đã hết hạn. Hãy nhờ quản trị viên gửi lại thư mời.",
              );
            }
            throw error;
          }
          toast.success(
            "Đã xác nhận email và kích hoạt tài khoản. Đăng nhập bằng mật khẩu ban đầu 123456789.",
          );
        } else {
          const result = await authService.resetPassword(
            resetToken,
            password,
            confirmPassword,
          );
          toast.success(result.message);
        }
        window.history.replaceState(
          null,
          "",
          window.location.pathname + "#/login",
        );
        setPassword("");
        setConfirmPassword("");
        setFormMode("login");
      } else if (formMode === "register") {
        const result = await authService.register({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
        });
        toast.success(result.message);
        setFormMode("login");
        setPassword("");
        setConfirmPassword("");
      } else {
        if (!email.trim() || !password)
          throw new Error("Vui lòng nhập email và mật khẩu.");
        const user = await authService.login(email.trim(), password, remember);
        if (!returningToBook) toast.success(`Xin chào, ${user.HoTen}!`);
        onLoginSuccess(user);
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Đăng nhập thất bại.";
      toast.error(
        message === "Invalid username or password."
          ? "Email hoặc mật khẩu không đúng."
          : message,
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f4f7fc] px-4 py-6 sm:px-8 sm:py-10 flex flex-col">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex w-fit items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-slate-600 hover:bg-white hover:text-[#0054A6] transition-colors"
      >
        <ArrowLeft className="h-4 w-4" /> Quay lại cổng thư viện
      </button>

      <div className="flex flex-1 items-center justify-center py-8">
        <section className="grid w-full max-w-5xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_24px_80px_rgba(15,23,42,0.10)] lg:grid-cols-[1fr_0.92fr]">
          <div className="relative hidden min-h-[590px] flex-col justify-between overflow-hidden bg-[#064b93] p-10 text-white lg:flex">
            <div
              aria-hidden="true"
              className="absolute inset-0 opacity-60"
              style={{
                background:
                  "radial-gradient(circle at 80% 12%, rgba(94,184,255,.65), transparent 34%), radial-gradient(circle at 5% 92%, rgba(69,117,255,.55), transparent 36%)",
              }}
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  "radial-gradient(rgba(255,255,255,.8) 0.8px, transparent 0.8px)",
                backgroundSize: "24px 24px",
              }}
            />
            <div className="relative flex items-center gap-3">
              <UitLogo className="h-12 w-12" />
              <div>
                <p className="font-semibold tracking-wide">THƯ VIỆN UIT</p>
                <p className="mt-0.5 text-xs text-blue-100">Cổng học liệu số</p>
              </div>
            </div>
            <div className="relative max-w-md">
              <p className="mb-4 text-xs font-semibold uppercase tracking-[0.2em] text-blue-200">
                Không gian tri thức
              </p>
              <h1 className="text-4xl font-semibold leading-tight tracking-tight">
                Đăng nhập để tiếp tục hành trình khám phá.
              </h1>
              <p className="mt-5 text-sm leading-6 text-blue-100">
                Tra cứu tài liệu, quản lý hoạt động thư viện và sử dụng các dịch
                vụ dành cho cộng đồng UIT.
              </p>
            </div>
            <div className="relative flex items-center gap-2 text-xs text-blue-100">
              <ShieldCheck className="h-4 w-4" /> Tài khoản được bảo vệ và phân
              quyền an toàn
            </div>
          </div>

          <div className="flex items-center px-6 py-9 sm:px-10 lg:px-12">
            <div className="mx-auto w-full max-w-sm">
              <div className="mb-8 lg:hidden">
                <UitLogo className="mb-4 h-12 w-12" />
                <p className="text-sm font-semibold text-[#0054A6]">
                  THƯ VIỆN UIT
                </p>
              </div>
              <p className="text-sm font-semibold text-[#0054A6]">
                CỔNG THƯ VIỆN UIT
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
                {formMode === "register"
                  ? "Tạo tài khoản"
                  : formMode === "forgot"
                    ? "Quên mật khẩu"
                    : formMode === "reset"
                      ? activationToken
                        ? "Xác nhận tài khoản"
                        : "Đặt mật khẩu mới"
                      : "Đăng nhập"}
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                {formMode === "register"
                  ? "Xác nhận email, sau đó chờ thủ thư hoặc quản trị viên duyệt tài khoản. Khi được duyệt, bạn có thể đăng nhập rồi gửi yêu cầu làm thẻ độc giả."
                  : formMode === "forgot"
                    ? "Nhập email đã liên kết, chúng tôi sẽ gửi hướng dẫn đặt lại mật khẩu."
                    : formMode === "reset"
                      ? activationToken
                        ? "Bấm xác nhận để kích hoạt tài khoản do thư viện tạo. Mật khẩu ban đầu là 123456789; bạn nên đổi sau khi đăng nhập."
                        : "Liên kết đặt lại chỉ dùng một lần và hết hạn sau 30 phút."
                      : "Đăng nhập bằng email đã liên kết với tài khoản thư viện hoặc Google."}
              </p>

              <form onSubmit={submit} className="mt-8 space-y-5">
                {formMode === "register" ? (
                  <label
                    className="block space-y-2 text-sm font-medium text-slate-700"
                    htmlFor="register-name"
                  >
                    Họ và tên
                    <input
                      id="register-name"
                      required
                      minLength={2}
                      maxLength={120}
                      value={fullName}
                      onChange={(event) => setFullName(event.target.value)}
                      autoComplete="name"
                      className="h-12 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                      placeholder="Nguyễn Văn A"
                    />
                  </label>
                ) : null}
                {formMode === "register" ||
                formMode === "forgot" ||
                formMode === "login" ? (
                  <label
                    className="block space-y-2 text-sm font-medium text-slate-700"
                    htmlFor="account-email"
                  >
                    Email
                    <span className="relative block">
                      <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="account-email"
                        type="email"
                        required
                        maxLength={254}
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        autoComplete="email"
                        className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                        placeholder="ban@example.com"
                      />
                    </span>
                  </label>
                ) : null}
                {formMode !== "forgot" &&
                !(formMode === "reset" && activationToken) ? (
                  <label
                    className="block space-y-2 text-sm font-medium text-slate-700"
                    htmlFor="login-password"
                  >
                    {formMode === "reset" ? "Mật khẩu mới" : "Mật khẩu"}
                    <span className="relative block">
                      <LockKeyhole className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="login-password"
                        type="password"
                        required
                        minLength={settingPassword ? 8 : undefined}
                        maxLength={128}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        autoComplete={
                          formMode === "login"
                            ? "current-password"
                            : "new-password"
                        }
                        className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                        placeholder="Nhập mật khẩu"
                      />
                    </span>
                  </label>
                ) : null}
                {settingPassword && (
                  <PasswordRequirements password={password} />
                )}
                {settingPassword ? (
                  <label
                    className="block space-y-2 text-sm font-medium text-slate-700"
                    htmlFor="confirm-password"
                  >
                    Xác nhận mật khẩu
                    <input
                      id="confirm-password"
                      type="password"
                      required
                      minLength={8}
                      maxLength={128}
                      value={confirmPassword}
                      onChange={(event) =>
                        setConfirmPassword(event.target.value)
                      }
                      autoComplete="new-password"
                      className="h-12 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                      placeholder="Nhập lại mật khẩu"
                    />
                  </label>
                ) : null}
                {formMode === "login" ? (
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <label className="inline-flex items-center gap-2 text-slate-600">
                      <input
                        type="checkbox"
                        checked={remember}
                        onChange={(event) => setRemember(event.target.checked)}
                        className="h-4 w-4 accent-[#0054A6]"
                      />
                      Nhớ đăng nhập
                    </label>
                    {formMode === "login" ? (
                      <button
                        type="button"
                        onClick={() => setFormMode("forgot")}
                        className="font-medium text-[#0054A6] hover:underline"
                      >
                        Quên mật khẩu?
                      </button>
                    ) : null}
                  </div>
                ) : null}
                <Button
                  type="submit"
                  variant="primary"
                  disabled={loading}
                  className="h-12 w-full rounded-xl text-sm"
                >
                  {loading
                    ? "Đang xử lý..."
                    : formMode === "register"
                      ? "Tạo tài khoản độc giả"
                      : formMode === "forgot"
                        ? "Gửi hướng dẫn"
                        : formMode === "reset"
                          ? activationToken
                            ? "Xác nhận email và kích hoạt"
                            : "Lưu mật khẩu mới"
                          : "Đăng nhập"}
                </Button>
              </form>

              {formMode === "login" && googleClientId ? (
                <div className="mt-6 space-y-4">
                  <div className="flex items-center gap-3 text-xs text-slate-400">
                    <span className="h-px flex-1 bg-slate-200" />
                    hoặc
                    <span className="h-px flex-1 bg-slate-200" />
                  </div>
                  <div
                    ref={googleButtonRef}
                    className="flex min-h-10 justify-center"
                  />
                </div>
              ) : null}
              <div className="mt-7 text-center text-sm text-slate-500">
                {formMode === "login" ? (
                  <>
                    Chưa có tài khoản?{" "}
                    <button
                      type="button"
                      onClick={() => setFormMode("register")}
                      className="font-semibold text-[#0054A6] hover:underline"
                    >
                      Đăng ký độc giả
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setPassword("");
                      setConfirmPassword("");
                      window.history.replaceState(
                        null,
                        "",
                        window.location.pathname + "#/login",
                      );
                      setFormMode("login");
                    }}
                    className="font-semibold text-[#0054A6] hover:underline"
                  >
                    Quay lại đăng nhập
                  </button>
                )}
              </div>
              {formMode === "login" ? (
                <p className="mt-5 text-center text-xs leading-5 text-slate-400">
                  Chỉ email Google đã liên kết với tài khoản thư viện mới được
                  phép đăng nhập.
                </p>
              ) : null}
            </div>
          </div>
        </section>
      </div>
      <p className="text-center text-xs text-slate-400">
        Trường Đại học Công nghệ Thông tin – ĐHQG-HCM
      </p>
    </main>
  );
}
