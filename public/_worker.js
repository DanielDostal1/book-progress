export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === 'book-progress.pages.dev') {
      return Response.redirect(`https://books.danieldostal.sk${url.pathname}${url.search}`, 301);
    }
    return env.ASSETS.fetch(request);
  },
};
