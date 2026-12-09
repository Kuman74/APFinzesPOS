"use strict";

const form = document.getElementById("login-form");
const password = document.getElementById("password");
const toggle = document.getElementById("login-toggle");
const submit = document.getElementById("login-submit");
const statusBox = document.getElementById("login-status");
const errorBox = document.getElementById("login-error");

toggle.hidden = false;
toggle.addEventListener("click", () => {
  const showing = password.type === "password";
  password.type = showing ? "text" : "password";
  toggle.firstChild.nodeValue = showing ? "Ocultar" : "Mostrar";
});

function loginError(response, fallback) {
  if (response.status === 429) {
    const seconds = Number(response.headers.get("Retry-After"));
    return Number.isFinite(seconds) && seconds > 0
      ? "Demasiadas tentativas. Tente novamente dentro de " + seconds + " s."
      : "Demasiadas tentativas. Tente novamente mais tarde.";
  }
  return fallback;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (submit.getAttribute("aria-disabled") === "true") return;

  errorBox.textContent = "";
  submit.setAttribute("aria-disabled", "true");
  submit.textContent = "A iniciar sessão…";
  statusBox.textContent = submit.textContent;
  try {
    const csrf = await fetch("/api/auth/csrf", { credentials: "same-origin" });
    if (!csrf.ok) {
      errorBox.textContent = loginError(csrf, "Não foi possível iniciar sessão. Tente novamente.");
      return;
    }
    const { csrfToken } = await csrf.json();
    const response = await fetch("/api/auth/login", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrfToken
      },
      body: JSON.stringify({
        username: form.elements.username.value,
        password: password.value
      })
    });
    if (!response.ok) {
      const message = [400, 401].includes(response.status)
        ? "Verifique o nome de utilizador e a palavra-passe e tente novamente."
        : "Não foi possível iniciar sessão. Tente novamente.";
      errorBox.textContent = loginError(response, message);
      return;
    }
    window.location.assign("/");
  } catch {
    errorBox.textContent = "Não foi possível contactar o ponto de venda. Tente novamente.";
  } finally {
    submit.textContent = "Entrar";
    submit.removeAttribute("aria-disabled");
    statusBox.textContent = "";
  }
});
