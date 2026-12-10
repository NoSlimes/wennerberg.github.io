---
id: tamashii
order: 70
navTitle: Tamashii
section: Collaborative game projects
highlighted: true
hidden: false
links:
  github: ''
  demo: https://futuregames.itch.io/tamashii
card:
  description: 2.5D two-player side-scrolling platformer in Unreal Engine 5, where the two characters are tethered together. I mainly worked in C++ on the tether, a spring of my own, and on player movement.
  imageCaption: Splash screen for Tamashii
  duration: 4 weeks
  teamSize: 11
pageTitle: Project - Tamashii
heroImage: /assets/uploads/tamashii.webp
heroVideoUrl: https://download.noslimes.com/Futuregames/GP4/Trailer_Tamashii_1min.mp4
projectName: Tamashii
projectType: 'Game Project 4 · Futuregames'
flairs:
- Unreal Engine 5
- Blueprints
- C++
- Group Project
- Futuregames
projectInfo:
- label: Team Size
  value: 11
- label: Engine
  value: Unreal Engine 5
- label: Language
  value: C++, Blueprints
- label: Duration
  value: 4 weeks
highlights:
- Built the tether that ties the two players together, and the volumes that keep them inside the playable space
- Built and tuned player movement, including jumping, wall jumps and double jumps

---

Tamashii is a 2.5D two-player side-scrolling platformer, made in Unreal Engine 5 by a team of 11 in four weeks. The two players are tied together by a tether, so neither of them can get far without the other. I worked on the tether and on player movement, almost all of it in C++.

## The Tether

The tether is the game's core mechanic. Because the players are tied together, one player's speed, jump timing and position change where the other one ends up.

I wrote the tether in C++ as my own spring, rather than using Unreal's physics constraints or cable component.

The first versions had a strong tether that one player could hang from and swing on. That was the original idea, but in four weeks it was too hard to tune and to build puzzles around. In the final game the spring is much weaker. The tether still pulls the players together and helps one of them catch up when they fall behind, but it isn't strong enough to swing on.

## Movement Bounds

The levels are 3D, but the game plays like a side-scroller. I built the movement bounds: volumes placed in the level that limit where the players can move, so they stay inside the playable space.

## Player Movement

I built the player movement on top of the tether: jumping, wall jumps and double jumps. Most of the work was tuning them, so they still feel responsive while the tether pulls on the player.
