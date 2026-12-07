(() => {
  const dark=matchMedia('(prefers-color-scheme: dark)').matches;
  const link=document.getElementById('tab-favicon');
  if(dark)link.href=link.dataset.dark;
  document.documentElement.dataset.iconTheme=dark?'moon':'earth';
})();
