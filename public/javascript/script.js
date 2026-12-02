// Example starter JavaScript for disabling form submissions if there are invalid fields
(() => {
  'use strict'

  // Fetch all the forms we want to apply custom Bootstrap validation styles to
  const forms = document.querySelectorAll('.needs-validation')

  // Loop over them and prevent submission
  Array.from(forms).forEach(form => {
    form.addEventListener('submit', event => {
      if (!form.checkValidity()) {
        event.preventDefault()
        event.stopPropagation()
      }

      form.classList.add('was-validated')
    }, false)
  })
})()
;(() => {
  const fallback = "/images/stay-image-fallback.svg";
  function replaceBroken(media) {
    if (!media.matches?.("img[data-wander-image]") || media.dataset.fallbackApplied) return;
    media.dataset.fallbackApplied = "true";
    media.src = fallback;
  }
  document.addEventListener("error", event => replaceBroken(event.target), true);
  for (const media of document.querySelectorAll("img[data-wander-image]")) {
    if (media.complete && media.currentSrc && media.naturalWidth === 0) replaceBroken(media);
  }
})();
