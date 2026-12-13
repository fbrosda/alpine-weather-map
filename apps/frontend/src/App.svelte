<script lang="ts">
  // Bootstrap placeholder: proves the dev server, Svelte 5 and the type/lint
  // gate work together. The map shell replaces this component (ADR-0014).
  const title = "Alpine Weather Map";
  const subtitle = "Terrain-aware weather for the Bavarian Alps";
</script>

<main>
  <h1>{title}</h1>
  <p>{subtitle}</p>
  <p class="status">
    Bootstrap only — the MapLibre map shell and the H3 weather layers arrive on
    feature branches.
  </p>
</main>

<style>
  :global(html, body) {
    margin: 0;
    height: 100%;
  }

  :global(body) {
    font-family:
      system-ui,
      -apple-system,
      "Segoe UI",
      sans-serif;
    background: #f5f6f7;
    color: #1d2330;
  }

  main {
    display: flex;
    min-height: 100vh;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    padding: 2rem;
    text-align: center;
  }

  h1 {
    margin: 0;
    font-size: clamp(1.75rem, 4vw, 2.75rem);
    letter-spacing: -0.02em;
  }

  p {
    margin: 0;
    max-width: 42ch;
  }

  .status {
    color: #5a6472;
    font-size: 0.95rem;
  }

  @media (prefers-color-scheme: dark) {
    :global(body) {
      background: #12161d;
      color: #e8ecf1;
    }

    .status {
      color: #9aa4b2;
    }
  }
</style>
