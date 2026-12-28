import type { FormEvent } from "react";

/**
 * Props for a form someone may send before the page has finished loading, on a
 * slow phone for example.
 *
 * Without `action`, the browser sends such a form itself: it reloads the page
 * and puts every named field in the address, passwords included. With it, React
 * holds on to the early tap and runs `submit` once the page is ready.
 *
 * Read the values from the form data, not from state: text typed, or filled in
 * by the browser, before the page was ready never reached the state.
 */
export function formProps(submit: (data: FormData) => Promise<void>) {
  return {
    action: submit,
    onSubmit(event: FormEvent<HTMLFormElement>) {
      event.preventDefault();
      void submit(new FormData(event.currentTarget));
    },
  };
}
