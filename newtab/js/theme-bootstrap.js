(() => {
  const dark=matchMedia('(prefers-color-scheme: dark)').matches;
  const link=document.getElementById('tab-favicon');
  link.href=dark?link.dataset.dark:link.dataset.light;
  document.documentElement.dataset.iconTheme=dark?'moon':'earth';
})();
