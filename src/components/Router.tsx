import {
  Children,
  isValidElement,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from "react";

// Router/Route never actually render — they're a declarative container the
// framework walks (collectRoutes) to build a path -> component table, the
// same "invisible JSX container" trick ElementProvider's Head/Portal use.
export function Router({ children }: { children?: ReactNode }) {
  return null;
}

export function Route(_props: { path: string; component: ComponentType }) {
  return null;
}

export function collectRoutes(router: ReactElement): Record<string, ComponentType> {
  const routes: Record<string, ComponentType> = {};

  Children.forEach((router.props as { children?: ReactNode }).children, (child) => {
    if (isValidElement(child) && child.type === Route) {
      const { path, component } = child.props as {
        path: string;
        component: ComponentType;
      };
      routes[path] = component;
    }
  });

  return routes;
}
