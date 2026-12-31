import rss from "@astrojs/rss";
import { getCollection } from "astro:content";

export async function GET(context: any) {
  const posts = await getCollection("blog");
  posts.sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());

  return rss({
    title: "SuLang Blog",
    description: "Updates and articles about SuLang, a modern programming language.",
    site: context.site ?? "https://sulang.dev",
    items: posts.map((post) => ({
      title: post.data.title,
      description: post.data.description,
      pubDate: post.data.pubDate,
      link: `/blog/${post.slug}/`,
      ...(post.data.heroImage && { content: `<img src="${post.data.heroImage}" />` })
    })),
    customData: `<language>en-us</language>`
  });
}
