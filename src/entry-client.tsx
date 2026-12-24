import "@fontsource/castoro/latin-400-italic.css";
import "@fontsource/castoro/latin-400.css";
import "@fontsource/zen-antique/latin-400.css";
import "@fontsource-variable/martian-mono/index.css";
import "./styles/highwater.css";
import { hydrateRoot, createRoot } from "react-dom/client";
import { App } from "./App";

const root = document.getElementById("root")!;
if (root.firstElementChild) hydrateRoot(root, <App />);
else createRoot(root).render(<App />);
