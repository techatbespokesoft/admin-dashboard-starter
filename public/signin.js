// Sign-in page: show the error state and keep the page the user asked for.
const params = new URLSearchParams(location.search);
document.querySelector("#error").hidden = !params.has("error");
const next = params.get("next");
if (next && next.startsWith("/") && !next.startsWith("//")) document.querySelector("#next").value = next;
