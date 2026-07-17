// Pure function, not read off `config` directly, purely so it can be unit
// tested against arbitrary publicPath values without needing to stub the
// module-scope config singleton (@constants/values's `config` is loaded
// once, at import time, from the real app.config.ts). HtmlTemplate.tsx is
// the one caller that reads config.build.publicPath and passes it in here.
export function withPublicPath(publicPath: string, src: string): string {
  return publicPath ? `${publicPath.replace(/\/$/, "")}${src}` : src;
}
