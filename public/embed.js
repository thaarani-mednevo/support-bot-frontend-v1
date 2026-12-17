// patient.mednevo.com page-la: <script src="https://support.mednevo.com/support/embed.js" defer></script>
(function () {
  var src = new URL(document.currentScript.src);
  var frame = document.createElement("iframe");
  frame.src = src.origin + "/support/";
  frame.title = "Mednevo Support";
  frame.allow = "microphone"; // needed for voice input inside the iframe
  frame.setAttribute("scrolling", "no");
  frame.setAttribute("allowtransparency", "true");
  frame.style.cssText = "position:fixed;right:8px;bottom:8px;border:0;z-index:2147483000;background:transparent";
   function size(open) {
    frame.style.right = frame.style.bottom = open ? "0" : "8px";
    frame.style.width = open ? "min(440px, 100%)" : "84px";
    frame.style.height = open ? "100%" : "84px";
  }
  size(false);
  window.addEventListener("message", function (e) {
    if (e.origin === src.origin && e.source === frame.contentWindow && e.data.type === "mednevo-support") size(e.data.open);
  });
  document.body.appendChild(frame);
})();
