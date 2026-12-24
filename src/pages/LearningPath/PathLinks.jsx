import { Link, useLocation, useNavigate } from "react-router-dom";

export const subjectUrl = id => "/lectures?subject=" + encodeURIComponent(id);
export const lessonUrl = id => "/lectures?lesson=" + encodeURIComponent(id);

// Remember only the two steps we own. A copied URL always has a real destination.
export function PathLink({ to, ...props }) {
  const { pathname, search, state } = useLocation();
  const parents = [pathname + search, ...(state?.pathParents || [])].slice(0, 2);
  return <Link {...props} to={to} state={{ pathParents: parents }} />;
}

export function ReturnLink({ to, focus, ...props }) {
  const { state } = useLocation();
  const navigate = useNavigate();
  const parents = state?.pathParents || [];
  const steps = parents.findIndex(url => url === to || (focus && url.startsWith(to + "&focus="))) + 1;
  const fallback = focus ? to + "&focus=" + encodeURIComponent(focus) : to;
  function back(event) {
    if (!steps || event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    navigate(-steps);
  }
  return <Link {...props} to={fallback} replace onClick={back} />;
}
