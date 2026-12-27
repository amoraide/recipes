// Brings the bar and footer up to date with my website, so that publishing the website changes them here too.
// The pages have their own copies. bar.js only replaces them, so nothing is missing if it never arrives.
// It is asked for after the page has loaded, because a slow answer would otherwise hold up the page.
addEventListener(
  'load',
  () => {
    const script = document.createElement('script');
    script.src = 'https://amoraide.dev/shared/bar.js';
    document.head.append(script);
  },
  { once: true },
);
