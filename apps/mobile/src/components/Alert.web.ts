import type { AlertButton, AlertOptions } from "react-native";

export const Alert = {
  alert(title: string, message?: string, buttons: AlertButton[] = [{ text: "OK" }], options?: AlertOptions) {
    const dialog = document.createElement("dialog");
    const heading = document.createElement("h2");
    heading.textContent = title;
    dialog.append(heading);
    dialog.setAttribute("aria-label", title);
    if (message) {
      const detail = document.createElement("p");
      detail.textContent = message;
      dialog.append(detail);
    }
    const controls = document.createElement("form");
    controls.method = "dialog";
    for (const [index, button] of buttons.entries()) {
      const control = document.createElement("button");
      control.textContent = button.text ?? "OK";
      control.value = String(index);
      control.autofocus = button.style === "cancel" || buttons.length === 1;
      controls.append(control);
    }
    dialog.append(controls);
    dialog.addEventListener("close", () => {
      const choice = dialog.returnValue;
      dialog.remove();
      if (choice === "") options?.onDismiss?.();
      else buttons[Number(choice)]?.onPress?.();
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
  },
};
