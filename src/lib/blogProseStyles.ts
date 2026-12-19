// Article typography shared by the public blog post page and the admin
// editor's preview, so the preview matches what visitors will see.
export const BLOG_PROSE_CSS = `
        .blog-prose {
          color: #1E3A5F;
          line-height: 1.75;
          overflow-wrap: break-word;
          word-wrap: break-word;
        }
        .blog-prose h2 {
          font-size: 1.4rem;
          font-weight: 700;
          color: #1E3A5F;
          margin-top: 2rem;
          margin-bottom: 0.65rem;
          line-height: 1.3;
        }
        .blog-prose h2:first-child { margin-top: 0; }
        .blog-prose h3 {
          font-size: 1.2rem;
          font-weight: 600;
          color: #1E3A5F;
          margin-top: 1.5rem;
          margin-bottom: 0.5rem;
          line-height: 1.35;
        }
        @media (min-width: 640px) {
          .blog-prose h2 { font-size: 1.75rem; margin-top: 2.25rem; }
          .blog-prose h3 { font-size: 1.35rem; margin-top: 1.75rem; }
        }
        .blog-prose p { margin-bottom: 1.1rem; color: #4A5568; }
        .blog-prose a {
          color: #0891B2;
          text-decoration: underline;
          text-underline-offset: 2px;
          word-break: break-word;
        }
        .blog-prose a:hover { color: #FF6B6B; }
        .blog-prose strong { color: #1E3A5F; font-weight: 600; }
        .blog-prose ul, .blog-prose ol {
          margin-bottom: 1.1rem;
          padding-left: 1.25rem;
        }
        .blog-prose ul { list-style: disc; }
        .blog-prose ol { list-style: decimal; }
        .blog-prose li {
          margin-bottom: 0.4rem;
          color: #4A5568;
        }
        .blog-prose blockquote {
          border-left: 4px solid #0891B2;
          padding: 0.25rem 0 0.25rem 1rem;
          margin: 1.5rem 0;
          color: #4A5568;
          font-style: italic;
        }
        .blog-prose code {
          background: #F5F7FA;
          padding: 0.15rem 0.4rem;
          border-radius: 0.25rem;
          font-size: 0.9em;
          word-break: break-word;
        }
        .blog-prose pre {
          background: #F5F7FA;
          padding: 1rem;
          border-radius: 0.5rem;
          overflow-x: auto;
          margin-bottom: 1.1rem;
        }
        .blog-prose pre code {
          background: transparent;
          padding: 0;
        }
        .blog-prose img {
          max-width: 100%;
          height: auto;
          border-radius: 0.75rem;
          margin: 1.5rem 0;
        }
        .blog-prose hr {
          border: 0;
          border-top: 1px solid #E2E8F0;
          margin: 2rem 0;
        }
        .blog-prose table {
          display: block;
          width: 100%;
          overflow-x: auto;
          margin-bottom: 1.1rem;
        }
`;
