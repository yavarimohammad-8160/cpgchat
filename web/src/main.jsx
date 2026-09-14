import "./pwa.js";
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles/app.css";
import { registerServiceWorker } from "./pwa.js";

createRoot(document.getElementById("root")).render(<App />);

window.addEventListener("load", () => {
  registerServiceWorker();
});
