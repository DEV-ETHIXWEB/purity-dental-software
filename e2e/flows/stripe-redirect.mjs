// Loaded into the app's server while the flow tests run: sends every call meant
// for Stripe to the stand-in in server.mjs, so nothing leaves this computer.
import http from "node:http";
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";

const realRequest = https.request;
https.request = function request(options, ...rest) {
  if (options?.host !== "api.stripe.com") return realRequest.call(this, options, ...rest);
  return http.request(
    { ...options, protocol: "http:", host: "127.0.0.1", port: process.env.FAKES_PORT, agent: undefined },
    ...rest,
  );
};
syncBuiltinESMExports();
