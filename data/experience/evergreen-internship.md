---
pageTitle: Experience - Evergreen IT Internship
heroImage: 
heroVideoUrl: 'https://www.youtube.com/watch?v=CqtJ_wnnvRw'
experienceName: Evergreen IT AB
navTitle: Evergreen Internship
order: 10
hidden: false
locked: false
experienceType: 'Internship · Evergreen Game Engine'
flairs:
- C++
- C#
- Azure DevOps
- GitHub
- Evergreen Game Engine
- Claude Code
experienceInfo:
- label: Role
  value: Game Programming Intern
- label: Company
  value: Evergreen IT AB
- label: Game
  value: Iterum
- label: Duration
  value: May - Dec 2026
- label: Location
  value: Remote (Stockholm)
- label: Engine
  value: Evergreen Game Engine (in-house)
highlights:
- Profiled and fixed a UI bottleneck in Iterum, taking large-army scenes from ~20 to ~55–60 FPS.
- Replaced linear scans for units, armies, settlements and tiles by ID with hash maps, about 895x faster in a benchmark.
- Started the team's Discord bot in C#, turning Discord messages into DevOps tickets.
card:
  role: Game Programming Intern
  dates: May – Dec 2026
  points:
  - Fixed a UI bottleneck in Iterum, taking large-army scenes from ~20 to ~55–60 FPS
  - Replaced linear ID lookups with hash maps, about 895x faster
  - Started the team's Discord bot, which turns conversations into DevOps tickets with the Claude API
links:
  github: ''
  website: 'https://iterum.gg/'
  blog: 'https://iterum.gg/blog/fixing-iterums-performance-issue-when-selecting-big-armies/'
---
I'm doing my internship at Evergreen IT, the studio behind [Iterum](https://iterum.gg/), a historically researched real-time strategy and city-builder set in Caesar's Gallic Wars, currently in Early Access on Steam. I work remotely with the team, mostly in C++ on the in-house Evergreen Game Engine, with some C# on the side for team tooling. Most of my work so far has been performance in the engine and the game, and the team's Discord bot.

## UI Lookup Optimization

Selecting a big army in Iterum used to drop the game to around 20 FPS and soft-lock the UI. The game kept running but clicks got stuck in a queue behind the army panel's updates and could take 10 seconds or more to go through, if they went through at all. The cause turned out to be the UI searching for its own elements by name, twice for every unit, every frame. This is how I tracked it down and fixed it. I also wrote this up for the Iterum blog as [Fixing Iterum's Performance Issue When Selecting Big Armies](https://iterum.gg/blog/fixing-iterums-performance-issue-when-selecting-big-armies/).

### How the UI Finds Its Elements

Iterum runs on the Evergreen Game Engine, which has its own UI system. Screens are parsed from declarative `.gui` files into a tree of UI elements that live on the graphics thread. The main gameplay thread doesn't touch elements directly; it queues messages to the graphics thread, and each message finds the element it targets by name, searching everything below the element it starts from. These messages all start from the root of the UI. Oskar Norberg goes deeper into the `.gui` format and the message system in [Crafting Iterum's Animation Editor](https://iterum.gg/blog/crafting-iterums-animation-editor/). For the army panel, the part of the tree that matters looks like this:

```
Hud
└─ ...
   └─ List lArmiesAndUnits
      └─ List lArmyUnits
         └─ CompositeButton ArmyUnitButton<id>   (one per unit)
            ├─ Element ArmyUnitButton_LeftCont
            │  ├─ Image Icon
            │  └─ Label Name
            └─ ColumnList ArmyUnitButton_RightCont
               ├─ Element HpBarFrame
               │  └─ Element ArmyUnitHp<id>
               └─ Element FoodBarFrame
                  └─ Element ArmyUnitFood<id>
```

### Finding the Bottleneck

All numbers below were measured on the commits right before and after the fix: FPS in a debug build, profiler numbers in both debug and release. Release is what players actually run, but debug is where the problem first showed up, so I looked at both.

![The test map, with armies of 10, 20, 30, 40, 50 and 100 units](/assets/uploads/evergreen-ui-test-map.webp)

On a test map, I selected an army of 50 units and ran Visual Studio's CPU Usage profiler. In a debug build, the graphics thread spent 64% of its time processing messages, and `UIElement::GetElementsByName` alone took 29%. In release, the figures were 60% and 48%. In debug, the name comparisons were only about 2%, so the cost looked like it was all in the walk. Release disagreed: with the walk optimized, the comparisons (`String::Equals`) took 34%, most of the lookup's time.

### Why It Was So Slow

While an army is selected, the HUD updates the HP and food bar of every unit in it, every frame, with one message per bar:

```cpp HUD bar updates, every frame
for (int i = 0; i < units.Size(); ++i) {
    Unit* unit = units[i];
    // ...
    QueueGraphics(new GMSetUIf("ArmyUnitHp" + unit->Id2Str(),
        UITarget::SizeRatioX, unit->HpRatio()));
    QueueGraphics(new GMSetUIf("ArmyUnitFood" + unit->Id2Str(),
        UITarget::SizeRatioX, unit->FoodSuppliesRatio()));
}
```

With 50 units that's 100 messages per frame, each one walking the whole tree from the root and allocating a new list at every element it visits. Every unit also added its own elements to the tree, so the cost grew with the square of the army size, O(n²): double the army, four times the work.

```cpp Old lookup, before the fix
List<UIElement*> UIElement::GetElementsByName(const String& byName, UIFilter filter) const {
    List<UIElement*> list;                       // a new list, at every element visited
    for (int i = 0; i < children.Size(); ++i) {
        UIElement* child = children[i];
        if (child->name == byName)               // a name comparison, at every element
            list.AddItem(child);
        List<UIElement*> childResults = child->GetElementsByName(byName, filter); // recurse
        if (childResults.Size())
            list.Add(childResults);              // merge the child's results upwards
    }
    return list;
}
```

The graphics thread has a 30 ms budget per frame for messages to keep the game from freezing, and the leftovers are put back for the next frame. Once the bar updates took longer than that, the queue started growing, and button presses ended up waiting behind old bar updates. Even with just 20 units selected, a button press could take 10 to 30 seconds to go through.

At 100 units, copying that growing queue became a bottleneck of its own. It's a classic death spiral: the bigger the queue, the longer each frame takes to get through it, and the more gets left over for the next one.

![The message queue falling further behind every frame](/assets/uploads/evergreen-ui-queue-loop.png)

### Caching Children by Name

I gave each UI element a cache of its children, keyed by a hash of its name. Names aren't unique (every unit button has its own `Icon`), so each hash points to a list of elements. The cache is marked dirty whenever a child is added, deleted, copied or renamed, along with the caches of every parent above it. When rebuilding the cache, each element adds its children's caches to its own, so a lookup on any element covers its whole subtree.

```cpp Name cache lookup
struct NameCacheEntry {
    UIElement* element = nullptr;
    String cachedName;
};

UnorderedMap<size_t, List<NameCacheEntry>> childElementNameCache;
bool childElementNameCacheDirty = true;

List<UIElement*> UIElement::GetElementsByName(const String& name, UIFilter filter) const {
    if (childElementNameCacheDirty)
        RebuildChildNameCache();

    List<UIElement*> list;
    const size_t nameHash = HashString(name);
    List<NameCacheEntry>* foundBucket = childElementNameCache.Get(nameHash);
    if (!foundBucket)
        return list;

    // Check the entries are still valid (same name, still in this tree),
    // otherwise rebuild and look again
    // ...
}
```

### Trade-offs

The cache isn't free. Every element adds its children's caches to its own, so an element deep in the tree is stored in every cache above it, and a change down there rebuilds all those caches on the next lookup. UI that changes every frame would pay that cost every frame.

It's still a good trade for the army panel. The panel's elements only change when a different army is selected, while with 50 units, the bar updates look up elements 100 times per frame, so one rebuild saves a lot of tree walks.

The cache also only covers the common lookup filters (`None`, `Visible` and `TopMostInStack`). The rest still walk the tree like before.

### Results

On the same map with the same army, the game went from **~20 FPS** to **~55–60 FPS** and the UI was responsive again. In debug, message processing dropped from 604 to 144 samples over the same amount of time, and from 64% to 20% of the graphics thread. `GetElementsByName` disappeared from the top functions in both builds. Rendering's share of the graphics thread rose from 18% to 60% in debug and from 30% to 65% in release.

{{compare:evergreen-ui-profile-before-50.webp|Before, 50 units (debug): message processing 64%, GetElementsByName 29%|evergreen-ui-profile-after-50.webp|After, 50 units (debug): message processing 20%, rendering 60%}}

At 100 units, `GetElementsByName` no longer shows up in the profiler either. In debug, message processing is still the biggest cost there, but in release, rendering went from 8% or less of the graphics thread to 50%, and message processing from 77% to 32%.

{{compare:evergreen-ui-profile-before-100.webp|Before, 100 units (debug): message processing 62%, GetElementsByName 22%|evergreen-ui-profile-after-100.webp|After, 100 units (debug): message processing 43%, rendering 32%}}

### Conclusion

Debug pointed at the tree walk and release pointed at the name comparisons, so profiling both builds paid off. The cache gets rid of both: one hash lookup, then a name check on the few elements that share that hash.

For players, it means you can select your whole army without the game grinding to a halt.

## World Lookups

### From Linear Scans to Hash Maps

The game itself had the same kind of problem. Units, armies and settlements refer to each other by ID instead of by pointer, so a unit's current defender, for example, is looked up by ID every time it's needed, and every network update looks up each unit it touches. `World` resolved all of those (units, armies, settlements, tiles, forts, nations and battles) with a linear scan over the whole list. Looking up an attack target checked units first, then armies, then settlements, so finding a settlement meant scanning every unit and army in the world before it:

```cpp GetTileById, before and after
// Before
Tile* World::GetTileById(int id) const {
    // zones is the list of every tile in the world
    for (int i = 0; i < zones.Size(); ++i) {
        auto z = zones[i];
        if (z->Id2() == id)
            return z;
    }
    return nullptr;
}

// After
Tile* World::GetTileById(int id) const {
    Tile* const* tilePtr = tileById.Get(id);
    return tilePtr ? *tilePtr : nullptr;
}
```

### Keeping the Maps in Sync

This was most of the work. Every add and remove method in `World` (`AddUnit`, `RemoveUnit`, `AddArmy`, `RemoveSettlement` and so on) now updates its map as well, and the maps are rebuilt after loading a save. This also meant fixing a few places, including unit tests, that modified the world's lists directly and bypassed the maps.

A benchmark test added during review measured 1,000 lookups in a list of 5,000 IDs at 8,057 µs with a linear scan and 9 µs with the map. That's about **895x** faster.

## Azure DevOps & GitHub

The team runs everything through Azure DevOps and GitHub. Tickets live in DevOps, and every change goes up as a pull request on GitHub and gets reviewed before it's merged. Same loop for everyone, interns included.

The project is split across three repos: the game, the engine, and the engine's prebuilt libraries. A single feature might touch more than one of them. For example, when I worked on the map editor's delete button, it needed an engine PR for the change to the file browser and a game PR to actually use it.

PRs usually require two approvals before merging, and reviewing goes both ways. Interns review each other's and everyone else's PRs, we don't just get reviewed.

## Team Discord Bot

I started a Discord bot to bring DevOps tickets and GitHub PRs into Discord, where the team actually talks. Every PR and every ticket gets its own Discord thread, and everything that happens to it (comments, reviews, state changes, merges) gets posted inside that thread.

### From Discord Message to DevOps Ticket

The biggest benefit is that nobody has to leave Discord to write a ticket. When someone posts a bug or an idea, anyone can right-click the message and select **Create Ticket**, or run `/createticket` inside a thread to use the entire conversation. From there:

1. **Pick the basics:** type, state, assignee and area path, plus optional instructions.
2. **Confirm the content:** the bot shows the messages and attachments it collected, with the option to leave attachments out.
3. **Fill in the fields:** the bot sends the conversation, along with any screenshots and logs, to Claude through the Claude API, which fills in the title, description and priority. For bugs that includes repro steps, expected vs actual outcome, severity and reproduction rate, and screenshots get placed in the field they illustrate.
4. **Review:** the preview lists existing tickets that look similar, so duplicates get caught, and every field can be edited before anything is created.
5. **Create:** the ticket is created in DevOps with its attachments uploaded, and shows up in Discord with its own thread like any other ticket.

If a conversation covers several separate issues, Claude can split it into one ticket per issue when splitting is turned on.

### Command Architecture

I built the bot in C# with Claude Code, using ASP.NET to receive webhooks and Discord.Net for the Discord side. My focus has been the architecture: every GitHub event type has its own handler, and a dispatcher sends each incoming event to the right one. Later, in a large refactor, I moved the slash commands over to the same pattern.

Before the refactor, all 22 commands lived in a single `SlashCommandHandler`, a 1,811-line chain of switch and if statements. Now each command is its own class marked with a `[SlashCommand]` attribute. The bot finds these classes at startup by scanning the assembly, so adding a command means adding a class, without touching the dispatcher:

```csharp A command class
[SlashCommand("score", "Show your score and stats, or view another user's score", "Scores")]
public class ScoreCommand : ISlashCommand
{
    private readonly ScoreService _scores;

    public ScoreCommand(ScoreService scores)
    {
        _scores = scores;
    }

    public SlashCommandBuilder Build() =>
        new SlashCommandBuilder()
            .WithDescription("Show your score and stats, or view another user's score")
            .AddOption("user", ApplicationCommandOptionType.User,
                "User to look up (defaults to yourself)", isRequired: false);

    public async Task ExecuteAsync(SocketSlashCommand command)
    {
        // Look up the score and respond with an embed
    }
}

// The score is just a fun metric I threw in: PRs, reviews and tickets give points, 
// and some people actually compete. I never bothered filtering out the bot itself, 
// so it's sitting at like 4th place since it touches so many tickets.
```

Having every command in the same shape paid off in other ways too. `/help` is generated from the attributes, so there's no list to keep up to date by hand, and the bot hashes each command's definition so that on startup it only re-registers with Discord the commands that have actually changed.

The bot has since grown to 30 commands. The team also uses it to assign a tester in DevOps when a ticket moves to testing (whoever has the fewest tickets in testing at the moment), and to link PRs and tickets that reference each other.

### When the Bot Misbehaved

The bot didn't always behave. Most of its bugs came from the same place: webhooks don't arrive once, in order, one at a time. They come in pairs, in the wrong order, and sometimes more than once, and every one of those cases showed up as a double post in Discord.

- **Two events for one change.** DevOps sends both `workitem.updated` and `workitem.commented` for a single comment. Both handlers looked for the ticket's Discord message, found none yet, and created one each. The same race happened when a new ticket got moved out of its first state right away: the state change arrived while the slower handler that creates the ticket was still waiting on Claude. I fixed both with a lock per ticket, so only one handler at a time can find or create its message.
- **Events in the wrong order.** GitHub sends `edited` and `submitted` at the same time when a review is submitted, sometimes `edited` first. Each handler now edits the review's message if the other one already posted it, and posts a new one otherwise.
- **The same event twice.** When DevOps doesn't get an answer in time, it sends the same notification again, and the bot pinged people twice for the same assignment. Now it remembers the notification ids it has already handled:

```csharp Skipping redelivered DevOps webhooks
private static readonly TimeSpan Window = TimeSpan.FromMinutes(15);
private readonly ConcurrentDictionary<string, DateTimeOffset> seen = new();

// True the first time a notification id is seen, false on a redelivery within the window
public bool TryClaim(string notificationId)
{
    DateTimeOffset now = DateTimeOffset.UtcNow;
    foreach ((string id, DateTimeOffset seenAt) in seen)
        if (now - seenAt > Window)
            seen.TryRemove(id, out _);

    return seen.TryAdd(notificationId, now);
}
```

The noisiest one was review requests. GitHub sends one `review_requested` event per reviewer, and each one carries the PR's whole reviewer list, so asking three people for a review posted three messages and pinged all three every time. Now the bot collects the requests for a few seconds and posts one message for the whole burst.

One bug was quiet instead of noisy. After a deploy, none of the slash command changes showed up in Discord, and nothing was logged. The cause was a single option description that was 109 characters long, over Discord's limit of 100. Building that one command threw, and it took the registration of every other command down with it. Each command is now built on its own, so a broken one gets skipped and logged instead of blocking the rest.
