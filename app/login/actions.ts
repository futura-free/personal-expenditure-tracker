"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";

import { createServerSupabaseClient } from "@/lib/supabase/server";

type AuthMode = "login" | "signup";

function redirectWithMessage(
  mode: AuthMode,
  kind: "error" | "message",
  message: string,
): never {
  const searchParams = new URLSearchParams({ [kind]: message, mode });
  redirect(`/login?${searchParams.toString()}`);
}

function readCredentials(formData: FormData, mode: AuthMode) {
  const email = readEmail(formData, mode);
  const passwordValue = formData.get("password");
  const password = typeof passwordValue === "string" ? passwordValue : "";

  if (password.length < 8) {
    redirectWithMessage(mode, "error", "密码至少需要 8 个字符。");
  }

  return { email, password };
}

function readEmail(formData: FormData, mode: AuthMode) {
  const emailValue = formData.get("email");
  const email = typeof emailValue === "string" ? emailValue.trim().toLowerCase() : "";

  if (!/^\S+@\S+\.\S+$/.test(email)) {
    redirectWithMessage(mode, "error", "请输入有效的邮箱地址。");
  }

  return email;
}

async function getConfirmationRedirectUrl() {
  const requestHeaders = await headers();
  const origin = requestHeaders.get("origin") ?? "http://localhost:3000";
  const redirectUrl = new URL("/login", origin);
  redirectUrl.searchParams.set("confirmed", "1");
  return redirectUrl.toString();
}

function getAuthErrorMessage(code: string | undefined) {
  switch (code) {
    case "invalid_credentials":
      return "邮箱或密码错误，请重新输入。";
    case "email_not_confirmed":
      return "请先完成邮箱确认后再登录。";
    case "email_address_not_authorized":
      return "当前邮件服务无法向这个地址发送确认邮件，请稍后重试或联系站点管理员。";
    case "user_already_exists":
    case "email_exists":
      return "这个邮箱已经注册，请直接登录。";
    case "weak_password":
      return "密码强度不足，请使用更长且更难猜的密码。";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "操作过于频繁，请稍后再试。";
    default:
      return "认证服务暂时无法完成操作，请稍后重试。";
  }
}

export async function login(formData: FormData) {
  const credentials = readCredentials(formData, "login");
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.signInWithPassword(credentials);

  if (error) {
    redirectWithMessage("login", "error", getAuthErrorMessage(error.code));
  }

  redirect("/");
}

export async function signup(formData: FormData) {
  const credentials = readCredentials(formData, "signup");
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signUp({
    ...credentials,
    options: {
      emailRedirectTo: await getConfirmationRedirectUrl(),
    },
  });

  if (error) {
    redirectWithMessage("signup", "error", getAuthErrorMessage(error.code));
  }

  if (!data.session) {
    redirectWithMessage(
      "login",
      "message",
      "确认邮件已发送。请点击邮件中的链接，再返回这里登录；也请检查垃圾邮件。",
    );
  }

  redirect("/");
}

export async function resendSignupConfirmation(formData: FormData) {
  const email = readEmail(formData, "signup");
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.resend({
    email,
    options: {
      emailRedirectTo: await getConfirmationRedirectUrl(),
    },
    type: "signup",
  });

  if (error) {
    redirectWithMessage("signup", "error", getAuthErrorMessage(error.code));
  }

  redirectWithMessage(
    "login",
    "message",
    "确认邮件已重新发送，请检查收件箱和垃圾邮件后完成确认。",
  );
}
