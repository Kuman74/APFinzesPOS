"use strict";

const form = document.getElementById("login-form");
const errorBox = document.getElementById("login-error");

async function getCsrfToken() {
  const response = await fetch("/api/auth/csrf", { credentials: "same-origin" });
  if (!response.ok) throw new Error("Não foi possível iniciar a sessão.");
  const data = await response.json();
  return data.csrfToken;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  errorBox.textContent = "";
  const button = form.querySelector("button");
  button.disabled = true;
  try {
    const csrfToken = await getCsrfToken();
    const response = await fetch("/api/auth/login", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrfToken
      },
      body: JSON.stringify({
        username: form.elements.username.value,
        password: form.elements.password.value
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Não foi possível iniciar a sessão.");
    window.location.assign("/");
  } catch (error) {
    errorBox.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
