"use strict";

function askAction(title, message, field) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.setAttribute("aria-label", title);
    const heading = document.createElement("h2");
    heading.textContent = title;
    const form = document.createElement("form");
    form.method = "dialog";
    form.append(heading);
    if (message) {
      const description = document.createElement("p");
      description.textContent = message;
      form.append(description);
    }
    let input;
    if (field) {
      const label = document.createElement("label");
      label.textContent = field.label;
      input = document.createElement("input");
      input.type = field.type || "text";
      input.value = field.value || "";
      input.minLength = field.minLength || 1;
      input.required = true;
      label.append(input);
      form.append(label);
    }
    const actions = document.createElement("div");
    actions.className = "admin-actions";
    const back = document.createElement("button");
    back.className = "button";
    back.type = "button";
    back.textContent = "Voltar";
    back.addEventListener("click", () => dialog.close());
    const submit = document.createElement("button");
    submit.className = "button button--primary";
    submit.textContent = field ? "Continuar" : title;
    actions.append(back, submit);
    form.append(actions);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      dialog.close("accepted");
    });
    dialog.append(form);
    document.body.append(dialog);
    dialog.addEventListener("close", () => {
      resolve(dialog.returnValue === "accepted" ? (input ? input.value : true) : null);
      dialog.remove();
    }, { once: true });
    dialog.showModal();
    (input || back).focus();
  });
}
