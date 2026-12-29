import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import BrowserLayoutSupport from "./components/common/BrowserLayoutSupport";
import { AuthProvider } from "./context/AuthContext";
import "./i18n";
import "@fontsource-variable/alexandria";
import "./index.css";

// "/graduation-Project" on GitHub Pages, "" locally (vite.config.js base).
const basename = import.meta.env.BASE_URL.replace(/\/+$/, "") || "/";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <AuthProvider>
      <BrowserRouter basename={basename}>
        <BrowserLayoutSupport />
        <App />
      </BrowserRouter>
    </AuthProvider>
  </React.StrictMode>
);
