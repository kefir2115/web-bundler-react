import { Router, Route } from "@components/Router";
import { Home } from "./pages/Home";
import { About } from "./pages/About";
import { Product } from "./pages/Product";
import { Docs } from "./pages/Docs";
import { Posts } from "./pages/Posts";
import { NotFound } from "./pages/NotFound";
import { SiteLayout } from "./layouts/SiteLayout";

const router = (
  <Router>
    <Route path="/" component={Home} />
    <Route path="/about" component={About} layout={SiteLayout} />
    <Route path="/product/:id" component={Product} />
    <Route path="/docs/*rest" component={Docs} layout={SiteLayout} />
    <Route path="/posts/:year/:month?/:day?" component={Posts} />
    <Route path="/404" component={NotFound} notFound />
  </Router>
);

export default router;
