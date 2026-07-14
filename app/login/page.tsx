import { login, resendSignupConfirmation, signup } from "./actions";
import { SubmitButton } from "./submit-button";

interface LoginPageProps {
  searchParams: Promise<{
    error?: string;
    error_code?: string;
    error_description?: string;
    confirmed?: string;
    message?: string;
    mode?: string;
  }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const confirmationLinkFailed =
    Boolean(params.error_code || params.error_description) ||
    params.error === "access_denied";
  const feedback = confirmationLinkFailed
    ? "邮箱确认链接无效或已过期，请重新发送确认邮件。"
    : params.error ??
      params.message ??
      (params.confirmed === "1" ? "邮箱已经确认，现在可以登录。" : undefined);
  const feedbackTone = params.error || confirmationLinkFailed ? "warning" : "success";

  return (
    <main className="auth-page" aria-labelledby="auth-title">
      <section className="auth-shell">
        <div className="auth-introduction">
          <p className="eyebrow">PERSONAL SPENDING</p>
          <h1 id="auth-title">管理自己的每一笔支出</h1>
          <p>
            登录后即可进入支出管理页面。账号之间完全隔离，其他用户无法查看你的记录。
          </p>
          <ul aria-label="账号功能说明">
            <li>刷新页面后保持登录</li>
            <li>每个账号拥有独立数据空间</li>
            <li>随时可以安全退出</li>
          </ul>
        </div>

        <div className="auth-card">
          {feedback ? (
            <div className={`auth-feedback feedback-${feedbackTone}`} role="status">
              {feedback}
            </div>
          ) : null}

          <section aria-labelledby="login-title">
            <p className="section-kicker">已有账号</p>
            <h2 id="login-title">登录</h2>
            <form action={login} className="auth-form">
              <div className="form-field">
                <label htmlFor="login-email">登录邮箱</label>
                <input
                  autoComplete="email"
                  defaultValue={params.mode === "login" ? undefined : ""}
                  id="login-email"
                  name="email"
                  placeholder="name@example.com"
                  required
                  type="email"
                />
              </div>
              <div className="form-field">
                <label htmlFor="login-password">登录密码</label>
                <input
                  autoComplete="current-password"
                  id="login-password"
                  minLength={8}
                  name="password"
                  required
                  type="password"
                />
              </div>
              <SubmitButton idleLabel="登录并进入" pendingLabel="正在登录…" />
            </form>
          </section>

          <div className="auth-divider" aria-hidden="true">
            <span>或</span>
          </div>

          <section aria-labelledby="signup-title">
            <p className="section-kicker">第一次使用</p>
            <h2 id="signup-title">注册新账号</h2>
            <form action={signup} className="auth-form">
              <div className="form-field">
                <label htmlFor="signup-email">注册邮箱</label>
                <input
                  autoComplete="email"
                  id="signup-email"
                  name="email"
                  placeholder="name@example.com"
                  required
                  type="email"
                />
              </div>
              <div className="form-field">
                <label htmlFor="signup-password">注册密码</label>
                <input
                  aria-describedby="signup-password-hint"
                  autoComplete="new-password"
                  id="signup-password"
                  minLength={8}
                  name="password"
                  required
                  type="password"
                />
                <p className="field-hint" id="signup-password-hint">
                  至少 8 个字符
                </p>
              </div>
              <SubmitButton idleLabel="创建账号" pendingLabel="正在注册…" />
            </form>

            <details className="confirmation-help">
              <summary>没有收到或需要重新发送确认邮件？</summary>
              <form action={resendSignupConfirmation} className="auth-form resend-form">
                <div className="form-field">
                  <label htmlFor="resend-email">注册邮箱</label>
                  <input
                    autoComplete="email"
                    id="resend-email"
                    name="email"
                    placeholder="name@example.com"
                    required
                    type="email"
                  />
                </div>
                <SubmitButton
                  idleLabel="重新发送确认邮件"
                  pendingLabel="正在发送…"
                />
              </form>
            </details>
          </section>
        </div>
      </section>
    </main>
  );
}
