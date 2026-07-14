"use server";

import { redirect } from "next/navigation";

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
  const emailValue = formData.get("email");
  const passwordValue = formData.get("password");
  const email = typeof emailValue === "string" ? emailValue.trim().toLowerCase() : "";
  const password = typeof passwordValue === "string" ? passwordValue : "";

  if (!/^\S+@\S+\.\S+$/.test(email)) {
    redirectWithMessage(mode, "error", "请输入有效的邮箱地址。");
  }
  if (password.length < 8) {
    redirectWithMessage(mode, "error", "密码至少需要 8 个字符。");
  }

  return { email, password };
}

function getAuthErrorMessage(code: string | undefined) {
  switch (code) {
    case "invalid_credentials":
      return "邮箱或密码错误，请重新输入。";
    case "email_not_confirmed":
      return "请先完成邮箱确认后再登录。";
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
  const { data, error } = await supabase.auth.signUp(credentials);

  if (error) {
    redirectWithMessage("signup", "error", getAuthErrorMessage(error.code));
  }

  if (!data.session) {
    redirectWithMessage(
      "login",
      "message",
      "注册申请已提交，请确认邮箱后再登录。",
    );
  }

  redirect("/");
}

