// Sign-in helper evaluated inside the Riot Client renderer that Hexcore
// starts with a local DevTools port. Never returns credentials or tokens.
//
// Adapted from LeagueAccounts (https://github.com/Tariolle/LeagueAccounts,
// src/riot_renderer.js), MIT License, Copyright (c) 2026 Florent:
//   Permission is hereby granted, free of charge, to any person obtaining a copy
//   of this software and associated documentation files (the "Software"), to deal
//   in the Software without restriction, including without limitation the rights
//   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
//   copies of the Software, and to permit persons to whom the Software is
//   furnished to do so, subject to the following conditions:
//   The above copyright notice and this permission notice shall be included in all
//   copies or substantial portions of the Software.
//   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
//   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
//   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
//   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
//   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
//   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
//   SOFTWARE.
(() => {
  const state = { result: "pending" };
  const field = name => document.querySelector(`input[name="${name}"]`);
  const props = input => input?.[Object.keys(input).find(k => k.startsWith("__reactProps$"))];
  const windowAction = name => window.riotInvoke({ request: JSON.stringify({ name, params: [] }) });
  globalThis.__hexcoreLogin = {
    ready: () => !!field("username") && !!field("password")
      && document.querySelector('[data-testid="login-form"]')?.dataset.loggingIn === "false",
    // What the page looks like, for the log when something doesn't match (no values, only shapes).
    diag: () => JSON.stringify({
      username: !!field("username"), password: !!field("password"),
      loggingIn: document.querySelector('[data-testid="login-form"]')?.dataset.loggingIn ?? null,
      scripts: [...document.scripts].map(s => (s.src ? new URL(s.src).pathname : "inline")).slice(0, 8),
    }),
    // true, or why it couldn't fill (logged by the app; never values).
    async fill(username, password) {
      if (navigator.webdriver) return "webdriver";
      if (!this.ready()) return "not_ready";
      const script = [...document.scripts].find(s => new URL(s.src || location.href).pathname.endsWith("/renderer.js"));
      if (!script) return "no_renderer_script";
      const source = await (await fetch(script.src)).text();
      // Where Riot's data binding comes from. Older builds export it from renderer.js itself
      // ("getBinding as x" near the end); since Riot Client 144 (Dec 2026) renderer.js imports it
      // from a hashed chunk ("import{…,p as getBinding,…}from"./assets/jsx-runtime-….js"").
      // Importing the same URL gives the page's own module instance, so the patch below applies.
      let module;
      let exportName = source.slice(-30000).match(/getBinding as ([\w$]+)/)?.[1];
      if (exportName) module = await import(script.src);
      else {
        const imported = /import\s*\{([^}]*\bas getBinding\b[^}]*)\}\s*from\s*["']([^"']+)["']/.exec(source);
        exportName = imported && /([\w$]+) as getBinding\b/.exec(imported[1])?.[1];
        if (!imported || !exportName) return "no_binding_export";
        module = await import(new URL(imported[2], script.src).href);
      }
      const binding = typeof module[exportName] === "function" ? module[exportName]() : null;
      if (!binding || typeof binding.post !== "function") return "binding_not_callable";
      const original = binding.post;
      // Record the result of the real sign-in request, and make sure it is for this account.
      binding.post = async function(route, body, ...rest) {
        if (route !== "/rso-authenticator/v1/authentication/riot-identity/complete") return original.call(this, route, body, ...rest);
        try {
          if (body?.username !== username || body?.password !== password) {
            state.result = "changed";
            throw new Error("login_target_changed");
          }
          password = "";
          const result = await original.call(this, route, body, ...rest);
          const error = typeof result?.error === "string" ? result.error.toLowerCase() : "";
          state.result = error.includes("captcha") ? "captcha_rejected"
            : error.includes("rate") ? "rate_limited" : error ? "rejected"
              : result?.type === "multifactor" ? "verification"
                : result?.type === "success" ? "success" : "pending";
          return result;
        } catch (error) {
          if (state.result === "pending") state.result = "rejected";
          throw error;
        } finally { password = ""; binding.post = original; }
      };
      windowAction("Window.Minimize");
      for (const [name, value] of [["username", username], ["password", password]]) {
        const input = field(name);
        if (typeof props(input)?.onChange !== "function") return `no_onchange:${name}`;
        if (input.disabled) return `disabled:${name}`;
        input.value = value;
        props(input).onChange({ target: input, currentTarget: input });
      }
      await new Promise(resolve => setTimeout(resolve, 300));
      const ok = [["username", username], ["password", password]].every(([name, value]) =>
        field(name)?.value === value && props(field(name))?.value === value);
      return ok || "value_not_kept";
    },
    submit() {
      const form = field("password")?.form;
      if (!form) return false;
      form.requestSubmit();
      return true;
    },
    status() {
      if (!["pending", "success", "verification"].includes(state.result)) return state.result;
      if (field("password") && !field("password").value && document.querySelector('[data-testid="login-form-error-tooltip"]')) return "rejected";
      const overlay = document.querySelector('[aria-label="hcaptcha challenge"]');
      const captcha = !!overlay && overlay.getBoundingClientRect().width > 0
        && getComputedStyle(overlay).visibility !== "hidden" && getComputedStyle(overlay).opacity !== "0";
      if (captcha || state.result === "verification") return "verification";
      return state.result;
    },
    showVerification() { windowAction("Window.Restore"); windowAction("Window.Show"); },
  };
  return true;
})()
