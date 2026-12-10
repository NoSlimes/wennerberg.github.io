---
id: slime-murderer
order: 45
section: Solo projects
navTitle: Slime Murderer
links:
  github: ''
  demo: https://download.noslimes.com/Projects/Games/SLIME%20MURDERER/SLIME%20MURDERER.zip
card:
  description: A Vampire Survivors-style survival game, made solo in my first course at Futuregames. Endless enemies, active and passive abilities, and status effects that run on a fixed tick.
  image: /assets/uploads/slime-murderer-00.webp
  imageCaption: Slime Murderer gameplay
  duration: 04/09-2024 - 10/10-2024
  teamSize: 1
pageTitle: Project - Slime Murderer
heroImage: /assets/uploads/slime-murderer-oob.webp
heroVideoUrl: ''
projectName: Slime Murderer
projectType: Course project · Game Programming with C#
flairs:
- Unity
- C#
- Futuregames
projectInfo:
- label: Project
  value: Course project, Futuregames
- label: Team Size
  value: 1
- label: Engine
  value: Unity
- label: Language
  value: C#
- label: Duration
  value: 5 weeks, revisited in 2025
- label: Key Features
  value: Endless | Abilities | Upgrades
highlights:
- Made solo in five weeks as my first course project at Futuregames, graded VG
- Abilities, upgrades and status effects as data, set up in the inspector
- Status effects and other timed gameplay run on a fixed 30-ticks-per-second clock
- Pooled enemies with spawning spread out over frames, so big waves don't stall the game
galleryImages:
- /assets/uploads/slime-murderer-00.webp
- /assets/uploads/slime-murderer-01.webp
videoURL: ''
---

Slime Murderer was my project in Game Programming with C#, my first course at Futuregames. The assignment was to make a game in the style of Vampire Survivors: survive endless waves of enemies and pick upgrades as you level up. I made it solo in about five weeks, and it was graded VG. The instructor's feedback is quoted on my [About page](/about.html).

## Replicating the Core Loop

I had never played Vampire Survivors, so I worked out its mechanics and pacing from gameplay videos and from what players wrote about it. Some systems, like the enemy spawn patterns and how the weapons behave, are my own interpretation. Unlike in Vampire Survivors, where weapons fire on their own, most abilities in Slime Murderer are active ones you fire yourself, with a few passive ones on top.

## A Fixed Tick for Gameplay

Timed gameplay, like status effects, doesn't count frames or seconds itself. A game ticker runs at 30 ticks per second, independent of the frame rate, and everything that registers with it gets a `Tick()` call. A status effect that lasts 5 seconds is 150 ticks, and one that deals damage every third of a second does so every 10 ticks, whatever the frame rate is.

```csharp The ticker catches up on any ticks a frame has missed
private void Update()
{
    float duration = 1f / TICKS_PER_SECOND;
    tickTimer += Time.deltaTime;

    while (tickTimer >= duration)
    {
        tickTimer -= duration;
        UpdateTick();
    }
}
```

## Status Effects as Classes

Each status effect, like poison, fire or healing, is its own class that inherits from a base `StatusEffect` and only says what happens each interval. An ability's settings hold the effect with `[SerializeReference]`, so the specific effect class is picked in the inspector, along with its duration, interval and damage. Adding a new effect means writing one small class, with no changes to the abilities that use it.

```csharp A new damage effect only needs its own class
public class FireStatusEffect : DamageStatusEffect
{
    public FireStatusEffect(IStatusEffectRecipient recipient, int durationTicks, int effectIntervalTicks, float damagePerInterval)
        : base(recipient, durationTicks, effectIntervalTicks, damagePerInterval) { }
}
```

## Hundreds of Enemies

With hundreds of enemies and projectiles on screen, creating and destroying GameObjects all the time would have been too slow. Enemies, projectiles and pickups all come from object pools, managed in one place with helper methods for spawning and returning objects. This was where I first wrote my own object pool. A reworked version of it now lives in my utility library, [UnityUtils](https://github.com/NoSlimes/UnityUtils).

Spawning is spread out as well. When a wave is due, the enemies go into a buffer, and the spawner takes at most 50 from it at a time, with a short delay between each, so a big wave doesn't land in a single frame.

## Coming Back to It

The instructor's main note was that the project was hard to navigate: there were so many layers and helper systems that it was hard to see what the game itself was doing. I've kept that in mind since.

In 2025 I came back to the project and kept working on it:

- An online scoreboard, backed by a small API of my own.
- I replaced a third-party in-game console with my own console and logging tools.
- Enemy spawning is now driven by spawn rules, set up as ScriptableObjects, that look at the player's level and how long the run has lasted.
- I refactored how character stats and upgrades work.
