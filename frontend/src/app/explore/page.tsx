import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import styles from './explore.module.css';

export const metadata: Metadata = {
  title: 'Explore | Marsfield',
  description: 'Start with a still, build a shot, or take an idea all the way to a video with Marsfield.',
  robots: { index: false, follow: false },
};

const cards = [
  { id: 'image', kicker: '01 / IMAGE STUDIO', title: 'Make the first frame', copy: 'Explore a look, build a reference, or generate an image from scratch.', action: 'Open image studio', href: '/?launch=text-to-image', cover: 'image' },
  { id: 'video', kicker: '02 / VIDEO STUDIO', title: 'Put it in motion', copy: 'Turn a concept into a moving shot with control over how the scene feels.', action: 'Open video studio', href: '/?launch=text-to-video', cover: 'video' },
  { id: 'influencer', kicker: '03 / CREATOR STUDIO', title: 'Build an AI creator', copy: 'Build a character you can bring back across clips and campaigns.', action: 'Open influencer studio', href: '/influencer', cover: 'creator' },
] as const;

const nextSteps = [
  { n: '04', title: 'Plan a YouTube video', copy: 'Take a premise into a structured long-form plan.', href: '/youtube' },
  { n: '05', title: 'Organize a storyboard', copy: 'Keep scenes and creative assets together by project.', href: '/projects' },
  { n: '06', title: 'Browse your assets', copy: 'Find a previous image or clip to build on.', href: '/library' },
  { n: '07', title: 'Transform a video', copy: 'Transfer a performance or swap one element in an existing clip.', href: '/transform' },
] as const;

function Arrow({ diagonal = false }: { diagonal?: boolean }) {
  return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" width="17" height="17">
    {diagonal ? <path d="M5 15 15 5M6 5h9v9" /> : <path d="M3 10h13m-5-5 5 5-5 5" />}
  </svg>;
}

function Brand() {
  return <Link className={styles.brand} href="/explore" aria-label="Marsfield Explore">
    <svg aria-hidden="true" viewBox="0 0 30 30" width="25" height="25" fill="none">
      <path d="M2 23 10.4 6l4.8 10.1L20.4 6 28 23h-5L20 15.3l-4.8 9.1-4.7-9L7 23Z" fill="currentColor" />
    </svg>
    <span>Marsfield<span className={styles.brandDot}>.</span></span>
  </Link>;
}

export default function ExplorePage() {
  return (
    <div className={styles.page}>
      <a href="#main-content" className={styles.skip}>Skip to content</a>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Brand />
          <nav className={styles.nav} aria-label="Explore navigation">
            <Link href="/explore" aria-current="page">Explore</Link>
            <Link href="/?launch=text-to-image">Image</Link>
            <Link href="/?launch=text-to-video">Video</Link>
            <Link href="/influencer">Influencers</Link>
            <Link href="/youtube">YouTube</Link>
          </nav>
          <Link href="/" className={styles.headerAction}>Open studio <Arrow diagonal /></Link>
        </div>
      </header>

      <main id="main-content" className={styles.frame}>
        <section className={styles.hero} aria-labelledby="explore-title">
          <Image className={styles.heroImage} src="/explore/threshold.webp" alt="" fill preload sizes="(max-width: 600px) 100vw, 96vw" unoptimized />
          <div className={styles.heroContent}>
            <div className={styles.eyebrow}><span /> THE AI CONTENT STUDIO</div>
            <h1 id="explore-title">Make the shot<br />you imagined<span>.</span></h1>
            <p>Generate frames, direct shots, and build a cast that comes back for the next scene.</p>
            <div className={styles.heroActions}>
              <Link href="/?launch=text-to-video" className={styles.primary}>Start creating <Arrow diagonal /></Link>
              <a href="#workflows" className={styles.secondary}>Explore workflows <Arrow /></a>
            </div>
          </div>
          <div className={styles.frameNote}>01 / THRESHOLD <span>•</span> CONCEPT ART</div>
        </section>

        <section className={styles.section} id="workflows" aria-labelledby="workflows-title">
          <div className={styles.sectionHead}>
            <div><div className={styles.sectionKicker}>THE CREATIVE TOOLKIT</div><h2 id="workflows-title">What are you making?</h2></div>
            <Link className={styles.sectionLink} href="/">View all studio tools <Arrow /></Link>
          </div>
          <div className={styles.grid}>
            {cards.map(({ id, kicker, title, copy, action, href, cover }) => (
              <article key={id} className={styles.card}>
                <Link href={href} aria-label={action} className={styles.cardLink}>
                  <div className={styles.cardArt} data-cover={cover} aria-hidden="true" />
                  <div className={styles.cardBody}><p className={styles.cardKicker}>{kicker}</p><h3>{title}</h3><p className={styles.cardDescription}>{copy}</p></div>
                  <span className={styles.cardArrow}><Arrow diagonal /></span>
                </Link>
              </article>
            ))}
          </div>
        </section>

        <section className={styles.next} aria-labelledby="next-title">
          <h2 id="next-title">Keep it moving</h2>
          <div className={styles.nextGrid}>
            {nextSteps.map(({ n, title, copy, href }) => (
              <Link key={n} href={href} className={styles.nextLink}>
                <span className={styles.step}>{n}</span><span><strong>{title}</strong><small>{copy}</small></span><Arrow diagonal />
              </Link>
            ))}
          </div>
        </section>

        <footer className={styles.footer}>
          <Brand />
          <span>AI CONTENT STUDIO</span>
          <div><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></div>
        </footer>
      </main>
    </div>
  );
}
