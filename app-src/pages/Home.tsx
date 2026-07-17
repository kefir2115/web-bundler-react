import { Head } from "@components/Head";
import { Link } from "@components/Link";
import { useSearchParams } from "@components/providers/SearchParamsProvider";
import { useState } from "react";

export function Home() {
  const [counter, setCounter] = useState(0);
  const searchParams = useSearchParams();
  const ref = searchParams.get("ref");

  function increment() {
    setCounter((prev) => prev + 1);
  }

  return (
    <div>
      <Head>
        <title>SSR app!</title>
      </Head>
      <span>Hi from SSR!</span>
      {ref && <div>{`Referred by: ${ref}`}</div>}
      <div onClick={increment}>{`Click me (${counter})`}</div>
      <img src="/image.png" alt="not loading" />
      <div>
        <Link to="/about">About</Link>
      </div>
      <div>
        <Link to="/product/1">Product 1</Link>
      </div>
      <div>
        <Link to="/docs/getting-started/install">Docs</Link>
      </div>
      <div>
        <Link to="/posts/2024/06">Posts</Link>
      </div>
      <div>
        <Link to="/?ref=home-link">Home (with ?ref=home-link)</Link>
      </div>
    </div>
  );
}
