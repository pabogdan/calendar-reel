import { createRoot } from "react-dom/client";
import { loadFlagFont } from "../ui/flagFont";
import { App } from "./App";

void loadFlagFont();

createRoot(document.getElementById("root")!).render(<App />);
