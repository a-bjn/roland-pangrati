import Image from "next/image";
import { Tour } from "@/components/Tour";
import { works, type Work } from "@/lib/works";

const EMAIL = "contact@rolandpangrati.com";

function Label({ work }: { work: Work }) {
  return (
    <div className="label">
      <h2>{work.title}</h2>
      <p>
        {work.year && `${work.year}. `}
        {work.technique}
        {work.size && (
          <>
            <br />
            {work.size}
          </>
        )}
      </p>
    </div>
  );
}

function stopClass(work: Work) {
  if (work.panels > 6) return "stop long";
  if (work.scroll) return "stop scroll";
  return work.year ? "stop" : "stop short";
}

export default function Home() {
  return (
    <Tour>
      <header>
        <a href="#top">Roland Pangrati</a>
        <nav aria-label="Main">
          <a href="#danube" className="story-link">Story</a>
          <a href="#rendezvous" className="story-link">Rooms</a>
          <a href="#promise">Screens</a>
          <a href="#withme">Canvases</a>
          <a href="#commission">Commission</a>
        </nav>
      </header>
      <main id="top">
        {works.map((work, i) => (
          <section key={work.id} id={work.id} data-stop className={stopClass(work)}>
            <div className="view">
              <Image
                src={`/art/${work.id}.webp`}
                alt={work.alt}
                width={work.width}
                height={work.height}
                unoptimized
                loading="lazy"
              />
              <p className="alt sr-only">{work.alt}</p>
              {work.scroll ? (
                // The same words are written on the scroll.
                <div className="sr-only">
                  <h2>{work.title}</h2>
                  <p>{work.text}</p>
                </div>
              ) : (
              <div className="notes">
                {i === 0 ? (
                  <div className="name">
                    <h1>Roland Pangrati</h1>
                    <p>Paintings and folding screens</p>
                  </div>
                ) : (
                  <Label work={work} />
                )}
                {i === 0 && <Label work={work} />}
                {work.text && <p className="story">{work.text}</p>}
                {work.poem && (
                  <figure className="story">
                    <blockquote>{work.poem}</blockquote>
                    <figcaption>Hiroko Narizuka, curator</figcaption>
                  </figure>
                )}
              </div>
              )}
            </div>
          </section>
        ))}
        <section id="commission" className="closing" data-closing>
          <div>
            <h2>Commission a work</h2>
            <p>Write to Roland Pangrati to ask for a work of art.</p>
            <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
          </div>
          <footer>© Roland Pangrati</footer>
        </section>
      </main>
    </Tour>
  );
}
