// Home page: compact experience cards (name, role, dates and 1-3 points) from
// data/experiences.yml. Only experiences with a "card" in their frontmatter get one.
async function injectExperienceCards() {
    const section = document.getElementById('experience');
    const grid = document.getElementById('experience-card-grid');
    if (!section || !grid) return;

    try {
        const response = await fetch('/data/experiences.yml');
        if (!response.ok) throw new Error(`Failed to fetch experiences.yml: ${response.statusText}`);

        const experiences = (jsyaml.load(await response.text()).experiences || [])
            .filter(e => e.hidden !== true && e.locked !== true && e.title && e.detailPageUrl);

        if (!experiences.length) {
            section.hidden = true;
            return;
        }

        grid.replaceChildren(...experiences.map(createExperienceCard));
    } catch (err) {
        console.error('Error loading experience:', err);
        section.hidden = true;
    }
}

function createExperienceCard(experience) {
    const card = document.createElement('article');
    card.className = 'experience-card';

    const header = document.createElement('header');
    header.className = 'experience-card__header';

    // The name is the card's link and stretches over the whole card (::after)
    const title = document.createElement('h3');
    title.className = 'experience-card__title';
    const link = document.createElement('a');
    link.className = 'experience-card__link';
    link.href = experience.detailPageUrl;
    link.textContent = experience.title;
    title.appendChild(link);
    header.appendChild(title);

    // Role · dates; each part stays on one line, so a long role wraps before the dates
    const metaParts = [experience.role, experience.dates].filter(Boolean);
    if (metaParts.length) {
        const meta = document.createElement('p');
        meta.className = 'experience-card__meta';
        metaParts.forEach((text, i) => {
            if (i) meta.appendChild(document.createTextNode(' · '));
            const part = document.createElement('span');
            part.textContent = text;
            meta.appendChild(part);
        });
        header.appendChild(meta);
    }
    card.appendChild(header);

    const points = (experience.points || []).slice(0, 3);
    if (points.length) {
        const list = document.createElement('ul');
        list.className = 'experience-card__points';
        points.forEach(point => {
            const item = document.createElement('li');
            item.textContent = point;
            list.appendChild(item);
        });
        card.appendChild(list);
    }

    const more = document.createElement('span');
    more.className = 'experience-card__more';
    more.setAttribute('aria-hidden', 'true');
    more.textContent = 'Read more →';
    card.appendChild(more);

    return card;
}

injectExperienceCards();
