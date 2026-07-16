import { Head } from "@components/Head";

export function About() {
  return (
    <div>
      <Head>
        <title>About — SSR app!</title>
      </Head>
      <span>This is the about page.</span>
      <div>
        <a href="/">Home</a>
      </div>
    </div>
  );
}
