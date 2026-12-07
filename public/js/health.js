async function checkHealth() {
  const target = document.querySelector("#health");
  try {
    const response = await fetch("/health", { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error("Health check failed");
    const result = await response.json();
    target.textContent = result.status === "ok"
      ? "Servidor operacional."
      : "Estado do servidor desconhecido.";
  } catch {
    target.textContent = "Não foi possível contactar o servidor.";
  }
}
checkHealth();
