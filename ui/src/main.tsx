import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { VirtualBoardWindow } from "./components/VirtualBoardWindow";
import "./index.css";

const params = new URLSearchParams(window.location.search);
const isBoardView = params.get("view") === "board";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isBoardView ? <VirtualBoardWindow /> : <App />}
  </StrictMode>
);
