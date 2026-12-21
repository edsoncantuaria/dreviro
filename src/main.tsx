import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/encode-sans/wght.css";
import "@fontsource-variable/inconsolata/wght.css";
import "./styles.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode><App /></StrictMode>,
);
