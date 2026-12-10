async function injectProjectSummaries() {
    const contentContainer = document.getElementById('project-card-container');
    if (!contentContainer) {
        console.error('Content container not found!');
        return;
    }

    try {
        const response = await fetch('/data/projects.yml');
        if (!response.ok) {
            throw new Error(`Failed to fetch projects.yml: ${response.statusText}`);
        }

        const yamlText = await response.text();
        const projectsData = jsyaml.load(yamlText);
        let projects = projectsData.summaries || [];
        const sectionDescriptions = projectsData.sectionDescriptions || {};

        // Filter out hidden and locked projects
        projects = projects.filter(p => p.hidden !== true && p.locked !== true);

        contentContainer.innerHTML = '';

        // Round tag icons on the cards: the shared logo (flairIconFile in header_footer.js).
        // Flairs without a logo are left off the cards; the project page still lists them.
        function renderFlair(flair) {
            const name = (flair || '').toString();
            const file = flairIconFile(name);
            if (!file) return '';
            return `<span class="project-flair project-flair--icon project-flair--logo" title="${name}"><img src="/assets/images/logos/${file}" alt="${name} logo" loading="lazy"/></span>`;
        }

        function renderToolbar(links) {
            const parts = [];
            if (links.github) parts.push(`<a class="tool-btn" href="${links.github}" target="_blank" rel="noopener noreferrer" aria-label="GitHub">${svgIcon('github')}</a>`);
            if (links.demo) parts.push(`<a class="tool-btn" href="${links.demo}" target="_blank" rel="noopener noreferrer" aria-label="Demo">${svgIcon('external')}</a>`);
            if (links.trello) parts.push(`<a class="tool-btn" href="${links.trello}" target="_blank" rel="noopener noreferrer" aria-label="Trello">${svgIcon('link')}</a>`);
            return `<div class="project-toolbar">${parts.join('')}</div>`;
        }

        function svgIcon(name) {
            if (name === 'github') return `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5C5.73.5.75 5.48.75 11.78c0 4.93 3.19 9.1 7.61 10.57.56.1.76-.24.76-.54 0-.27-.01-1-.02-1.95-3.09.67-3.74-1.49-3.74-1.49-.5-1.27-1.22-1.61-1.22-1.61-.99-.68.08-.67.08-.67 1.09.08 1.66 1.12 1.66 1.12.97 1.66 2.55 1.18 3.17.9.1-.7.38-1.18.69-1.45-2.47-.28-5.06-1.24-5.06-5.52 0-1.22.44-2.22 1.16-3-.12-.28-.5-1.41.11-2.94 0 0 .95-.3 3.12 1.15a10.8 10.8 0 0 1 2.84-.38c.96 0 1.93.13 2.84.38 2.17-1.45 3.12-1.15 3.12-1.15.61 1.53.23 2.66.11 2.94.72.78 1.16 1.78 1.16 3 0 4.29-2.6 5.24-5.08 5.52.39.34.73 1.02.73 2.06 0 1.49-.01 2.69-.01 3.06 0 .3.2.65.77.54A11.29 11.29 0 0 0 23.25 11.8C23.25 5.48 18.27.5 12 .5z"></path></svg>`;
            if (name === 'external') return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>`;
            return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>`;
        }

        function parseYouTubeStart(raw) {
            if (!raw) return 0;
            if (/^\d+$/.test(raw)) return Number(raw);

            const match = raw.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i);
            if (!match) return 0;
            const hours = Number(match[1] || 0);
            const minutes = Number(match[2] || 0);
            const seconds = Number(match[3] || 0);
            return (hours * 3600) + (minutes * 60) + seconds;
        }

        function getYouTubeEmbedUrl(url) {
            if (!url) return '';
            let videoId = '';
            let start = 0;

            try {
                const urlObj = new URL(url, window.location.href);
                const host = urlObj.hostname.toLowerCase();

                if (host.includes('youtu.be')) {
                    videoId = urlObj.pathname.replace(/^\//, '');
                } else if (host.includes('youtube.com')) {
                    if (urlObj.pathname.startsWith('/watch')) {
                        videoId = urlObj.searchParams.get('v') || '';
                    } else if (urlObj.pathname.startsWith('/embed/')) {
                        videoId = urlObj.pathname.split('/').pop() || '';
                    }
                }

                const tParam = urlObj.searchParams.get('t') || urlObj.searchParams.get('start');
                start = parseYouTubeStart(tParam);
            } catch (e) {
                const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/))([a-zA-Z0-9_-]{6,})/);
                if (!match) return '';
                videoId = match[1];
            }

            if (!videoId) return '';
            // Autoplays muted but stays hidden until the card is hovered (setupBackgroundVideo):
            // pausing a YouTube clip from code flashes YouTube's pause icon over it
            return youTubeBackgroundSrc(videoId, start);
        }

        function getDirectVideoMimeType(url) {
            if (!url) return '';

            try {
                const pathname = new URL(url, window.location.href).pathname.toLowerCase();
                if (pathname.endsWith('.mp4')) return 'video/mp4';
                if (pathname.endsWith('.webm')) return 'video/webm';
                if (pathname.endsWith('.ogg') || pathname.endsWith('.ogv')) return 'video/ogg';
            } catch (e) {
                const lower = url.toLowerCase();
                if (lower.includes('.mp4')) return 'video/mp4';
                if (lower.includes('.webm')) return 'video/webm';
                if (lower.includes('.ogg') || lower.includes('.ogv')) return 'video/ogg';
            }

            return '';
        }

        function getCardMediaHtml(videoUrl, title, imageSrc) {
            const trailerEmbed = getYouTubeEmbedUrl(videoUrl);
            if (trailerEmbed) {
                return `<div class="card-bg card-media" style="background-image: url('${imageSrc}');" aria-hidden="true"><iframe src="${trailerEmbed}" title="${title} preview" frameborder="0" allow="autoplay; encrypted-media" allowfullscreen></iframe></div>`;
            }

            const mimeType = getDirectVideoMimeType(videoUrl);
            if (mimeType) {
                const autoplay = cardClipsWaitForHover() ? '' : 'autoplay';
                return `<div class="card-bg card-media" style="background-image: url('${imageSrc}');" aria-hidden="true"><video ${autoplay} muted loop playsinline preload="metadata" poster="${imageSrc}"><source src="${videoUrl}" type="${mimeType}"/></video></div>`;
            }

            return `<div class="card-bg" style="background-image: url('${imageSrc}');" aria-hidden="true"></div>`;
        }

        function parseProjectDate(dateText) {
            const match = (dateText || '').trim().match(/^(\d{1,2})\/(\d{1,2})-(\d{4})$/);
            if (!match) return null;

            const day = Number(match[1]);
            const month = Number(match[2]);
            const year = Number(match[3]);

            if (month < 1 || month > 12 || day < 1 || day > 31) return null;

            const utcDate = new Date(Date.UTC(year, month - 1, day));
            if (
                utcDate.getUTCFullYear() !== year ||
                utcDate.getUTCMonth() !== month - 1 ||
                utcDate.getUTCDate() !== day
            ) {
                return null;
            }

            return utcDate;
        }

        function formatProjectDuration(durationValue) {
            if (durationValue === null || durationValue === undefined) return '';

            const raw = String(durationValue).trim();
            if (!raw) return '';

            const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

            const shortWeekMatch = raw.match(/^(\d+)\s*weeks?$/i);
            if (shortWeekMatch) {
                return plural(Number(shortWeekMatch[1]), 'week');
            }

            const rangeMatch = raw.match(/^(\d{1,2}\/\d{1,2}-\d{4})\s*-\s*(\d{1,2}\/\d{1,2}-\d{4})?\s*$/);
            if (!rangeMatch) return raw;

            const startDate = parseProjectDate(rangeMatch[1]);
            if (!startDate) return raw;

            // Still going: "Since Sep 2025"
            if (!rangeMatch[2]) {
                const month = startDate.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
                return `Since ${month} ${startDate.getUTCFullYear()}`;
            }

            const endDate = parseProjectDate(rangeMatch[2]);
            if (!endDate || endDate.getTime() < startDate.getTime()) return raw;

            // Weeks for short projects, months once it's past about three months
            const days = (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24);
            const weeks = Math.floor(days / 7);
            if (weeks < 13) return plural(Math.max(weeks, 1), 'week');
            return plural(Math.round(days / 30.44), 'month');
        }

        function formatProjectMeta(project) {
            const parts = [];

            const hasTeamSize = project.teamSize !== undefined && project.teamSize !== null && String(project.teamSize).trim() !== '';
            if (hasTeamSize) {
                const rawTeamSize = String(project.teamSize).trim();
                const numericTeamSize = Number(rawTeamSize);

                if (Number.isInteger(numericTeamSize) && numericTeamSize > 0) {
                    if (numericTeamSize === 1) {
                        parts.push('Solo');
                    } else {
                        parts.push(`${numericTeamSize}-person team`);
                    }
                } else {
                    parts.push(rawTeamSize);
                }
            }

            const rawDuration = project.duration && typeof project.duration === 'object'
                ? project.duration.value
                : project.duration;
            const rawStatus = project.duration && typeof project.duration === 'object'
                ? project.duration.status
                : project.status;

            const durationText = formatProjectDuration(rawDuration);
            if (durationText) {
                parts.push(durationText);
            }

            const statusText = rawStatus === null || rawStatus === undefined
                ? ''
                : String(rawStatus).trim();
            if (statusText) {
                parts.push(statusText.charAt(0).toUpperCase() + statusText.slice(1));
            }

            return parts.join(' · ');
        }

        function createProjectCard(project) {
            const projectDiv = document.createElement('div');
            projectDiv.classList.add('summary_container');
            if (project.highlighted) projectDiv.classList.add('highlighted');

            const flairsHTML = (project.flairs || []).map(renderFlair).filter(Boolean).join(' ');

            const mediaHtml = getCardMediaHtml(project.cardVideoUrl, project.title, project.imageSrc);
            const metaLabel = formatProjectMeta(project);

            // The art fills the card; the text sits in a strip along the bottom.
            // The project name is the card's link and stretches over the whole card
            // (.project-card__link::after), so the card works with the keyboard and Ctrl+click.
            const trello = project.links && project.links.trello;
            const projectHTML = `
            <div class="project_summary">
                ${mediaHtml}
                ${renderToolbar(project.links || {})}
                <div class="project-card-content">
                    <p class="project-card__type">${project.projectType}</p>
                    <h3 class="project-card__title"><a class="project-card__link" href="${project.detailPageUrl}">${project.title}</a></h3>
                    ${metaLabel ? `<p class="project-card__meta">${metaLabel}</p>` : ''}
                    <div class="project-flairs">${flairsHTML}</div>
                    <p class="project-card__description">${project.description}</p>
                    ${trello ? `<div class="project-links"><a href="${trello}" class="button button--secondary" target="_blank" rel="noopener noreferrer">Trello</a></div>` : ''}
                </div>
            </div>
    `;
            projectDiv.innerHTML = projectHTML;

            // Plain clicks grow the card into the project page; Ctrl/Shift/middle clicks
            // just open the link as usual
            projectDiv.querySelector('.project-card__link').addEventListener('click', (e) => {
                if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                launchCard(projectDiv, project);
            });

            return projectDiv;
        }

        // Shared with the sidebar (header_footer.js) so both list projects in the same order
        const { hasSections, groups: groupedProjects } = groupProjectsForDisplay(projects);

        groupedProjects.forEach(group => {
            const sectionContainer = hasSections
                ? document.createElement('div')
                : contentContainer;

            if (hasSections) {
                sectionContainer.classList.add('project-card-section');
                const header = document.createElement('header');
                header.classList.add('project-card-section__header');

                // "Label - Heading" -> small label + heading; a plain name is just the heading
                const [labelText, titleText] = group.sectionName.includes(' - ')
                    ? group.sectionName.split(/ - (.+)/)
                    : ['', group.sectionName];
                if (labelText) {
                    const label = document.createElement('p');
                    label.classList.add('project-card-section__label');
                    label.textContent = labelText;
                    header.appendChild(label);
                }

                const heading = document.createElement('h2');
                heading.classList.add('h3', 'project-card-section__title');
                heading.textContent = titleText;
                header.appendChild(heading);

                const rawDescription = sectionDescriptions[group.sectionName];
                const sectionDescription = typeof rawDescription === 'string' ? rawDescription.trim() : '';
                if (sectionDescription) {
                    const description = document.createElement('p');
                    description.classList.add('project-card-section__description');
                    description.textContent = sectionDescription;
                    header.appendChild(description);
                }
                sectionContainer.appendChild(header);
            }

            const grid = document.createElement('div');
            grid.classList.add('project-card-grid');

            group.projects.forEach(project => {
                grid.appendChild(createProjectCard(project));
            });

            sectionContainer.appendChild(grid);

            if (hasSections) {
                contentContainer.appendChild(sectionContainer);
            }
        });

    } catch (err) {
        console.error('Error loading projects:', err);
        contentContainer.innerHTML = '<p>Sorry, there was an error loading projects.</p>';
    }
}

// Card-to-page transition: the clicked card's art grows into the project page's hero.
// The card's art gets the shared transition name (.is-launching in _project_summary.scss),
// and its image is handed to project.html so the hero shows it from the very first frame.
function launchCard(card, project) {
    document.querySelectorAll('.summary_container.is-launching').forEach(c => c.classList.remove('is-launching'));
    card.classList.add('is-launching');
    try {
        sessionStorage.setItem('cardArt', JSON.stringify({ page: project.detailPageUrl, image: project.imageSrc }));
    } catch (e) { /* storage blocked: the page still opens, just without the morph */ }
}

// Coming back to this page from the browser's cache, the project hero shrinks back into
// the card it came from. Once that's done, the card goes back to normal.
window.addEventListener('pagereveal', (e) => {
    const reset = () => document.querySelectorAll('.summary_container.is-launching').forEach(c => c.classList.remove('is-launching'));
    if (e.viewTransition) e.viewTransition.finished.finally(reset);
    else reset();
});

injectProjectSummaries();
