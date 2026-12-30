import {useAuth} from "./context/AuthContext";
import AppRoutes from "./routes/AppRoutes";
import {TutorCompanionProvider} from "./companion/TutorCompanionContext.jsx";
import {Provider} from "./settings/provider";
export default function App(){
 const {auth}=useAuth();
 return <Provider key={auth.token||"guest"}><TutorCompanionProvider><AppRoutes/></TutorCompanionProvider></Provider>
}
