import { createRoot } from "react-dom/client";
import ChatBot from "./ChatBot.jsx";
import "@fontsource/manrope/400.css";
import "@fontsource/manrope/500.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "./styles.css";

createRoot(document.getElementById("root")).render(<ChatBot />);
