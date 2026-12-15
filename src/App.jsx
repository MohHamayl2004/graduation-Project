import {useAuth} from "./context/AuthContext";
import { useEffect } from "react";
import AppRoutes from "./routes/AppRoutes";
import {TutorCompanionProvider} from './companion/TutorCompanionContext.jsx';

export default function App() {
  useEffect(() => {
    document.documentElement.lang = "ar";
    document.documentElement.dir = "rtl";
  }, []);

  const {auth}=useAuth();
  return <TutorCompanionProvider key={auth.token || "guest"}><AppRoutes /></TutorCompanionProvider>;
}
