import { Router, Route } from "@components/Router";
import { mountRouter } from "@client/mount";
import { Home } from "./pages/Home";
import { About } from "./pages/About";

const router = (
  <Router>
    <Route path="/" component={Home} />
    <Route path="/about" component={About} />
  </Router>
);

mountRouter(router);

export default router;
