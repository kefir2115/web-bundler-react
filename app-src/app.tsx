import { Router, Route } from "@components/Router";
import { mountRouter } from "@client/mount";
import { Home } from "./pages/Home";
import { About } from "./pages/About";
import { Product } from "./pages/Product";

const router = (
  <Router>
    <Route path="/" component={Home} />
    <Route path="/about" component={About} />
    <Route path="/product/:id" component={Product} />
  </Router>
);

mountRouter(router);

export default router;
