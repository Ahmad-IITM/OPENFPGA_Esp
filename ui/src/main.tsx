import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { VirtualBoardWindow } from "./components/VirtualBoardWindow";
import { initTheme } from "./utils/theme";
import "./index.css";

initTheme();

const params = new URLSearchParams(window.location.search);
const isBoardView = params.get("view") === "board";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isBoardView ? <VirtualBoardWindow /> : <App />}
  </StrictMode>
);
