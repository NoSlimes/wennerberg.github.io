---
id: planetfactory
order: 20
navTitle: PlanetFactory
section: Solo projects
highlighted: true
links:
  github: ''
  demo: ''
card:
  type: PvP Factory Builder
  description: A multiplayer factory builder on hex-tiled planets. Build production chains, then fire missiles at the other players' planets. Fully server-authoritative.
  image: /assets/uploads/nuke_command.webp
  imageCaption: In-progress image
  duration: 13/11-2025 -
  status: on and off
  teamSize: 1
pageTitle: Project - PlanetFactory
heroImage: /assets/uploads/planetfactoryplanets.webp
heroVideoUrl: ''
projectName: PlanetFactory
projectType: 'PvP Factory Builder · Solo Project'
flairs:
- Unity
- C#
- Networking (NGO)
- Systems Architecture
projectInfo:
- label: Status
  value: On and off
- label: Engine
  value: Unity 6 (Addressables + NGO)
- label: Language
  value: C#
- label: Started
  value: Nov 2025
codeLanguage: csharp
highlights:
- Every client generates the same 10,242-tile hex planet from one synced seed
- Server-authoritative building, production chains and missile combat
- Missiles and planet orbits are rebuilt on each client from server time, not streamed
- Items and structures are sent as 2-byte IDs, and forests are GPU-instanced
---

PlanetFactory is a multiplayer factory builder I'm making on my own in Unity 6 with Netcode for GameObjects. Every player gets their own planet orbiting a sun, covered in hexagonal tiles. You mine ore and cut wood, process it into ingots and planks, assemble those into missiles, and fire them at the other players' planets to blow holes in their factories. Everything runs on the server: clients ask to build or attack, and the server decides what actually happens.

## The Hex Planet

The planets are built from an icosahedron (the 20-sided die shape) that is split into smaller triangles five times and pushed out into a sphere. Turning that mesh "inside out", so every corner becomes a tile, gives **10,242 tiles per planet**: hexagons everywhere except for exactly 12 pentagons, which no sphere can avoid. After generation the tiles are renumbered in rings from the north pole outward, so tiles that are close together also have IDs that are close together.

Each tile gets a height and a biome from noise, and the planet is split into chunks that each have their own mesh and collider. Forests are drawn with GPU instancing straight from per-chunk lists, without a GameObject per tree, and chunks that aren't visible are skipped. There's also A\* pathfinding across the tile graph, using the angle between tiles as the distance estimate and adding extra cost for slopes and rough biomes. So far it's only used in a test scene.

## One Number Per Planet

Sending 10,242 tiles' worth of terrain, biomes, resources and trees over the network would be expensive. Instead, the server picks a random seed for each planet, and that single number is all that gets synced. Every client generates the planet itself from the seed.

That only works if every client gets exactly the same result. Each part of the planet (terrain, biomes, resources, forests and so on) is a component, and each one gets its own random number generator made from the planet's seed, always in the same order. Adding a new component can't shift the random numbers of the ones before it.

```csharp Every client builds the same planet from the synced seed
private void GenerateWithSeed(int s)
{
    rootRng = new(s);
    componentRngs = new System.Random[planetComponents.Length];

    // The components are in the same order on all clients
    for (int i = 0; i < planetComponents.Length; i++)
        componentRngs[i] = new(rootRng.Next());

    for (int i = 0; i < planetComponents.Length; i++)
        planetComponents[i].GenerateComponent(componentRngs[i], IsServer);
}
```

Only the things that change during play are synced on top of that: tile damage and destruction, what's built where, item buffers, conveyor contents and power. Players who join late regenerate the planet from the seed and then apply the synced changes on top.

## Building and Production

When a player places a structure, the server checks the cost, the tile and the placement rules (biome, what's already there, where its inputs and outputs go) before accepting it. Conveyors can be drawn by dragging across tiles, and the whole line is sent to the server as a single request. Accepted structures don't just pop into existence: a delivery pod flies in from the hub planet and lands on the tile, with a ghost of the building waiting there until it arrives.

Drills and woodcutters pull resources from the tile they're on. Processers turn ore into ingots and logs into planks, and assemblers combine planks and iron ingots into missiles. For now, factories don't have a recipe picked by the player; they work out the recipe from whatever items arrive in their input slots, though that's likely to change. Conveyors connect it all, with splitters for branching and a space elevator that moves items into the player's inventory, which is what pays for new buildings. Each planet also has a power budget, and factories slow down when there isn't enough power to go around.

## Missiles Without Streaming Positions

Missiles from the factory line are fed into rocket silos. When a player attacks, the server picks the silo facing the target most directly, takes a missile out of it and fires it at the chosen tile on the enemy planet.

Streaming the missile's position every frame would be wasteful, especially since both planets are orbiting and spinning while it flies. Instead, the server sends the source and target tile IDs, the shape of the arc, the travel time and the server time it was fired. Every client rebuilds the same curve between the two tiles and moves the missile along it based on the server's clock, updating the curve every frame as the planets move. The server runs the same path and applies the damage when the missile arrives, hurting tiles around the impact less the further they are from it.

```csharp Clients rebuild the missile's path from tile IDs and server time
ProjectilePath pPath = new ProjectilePath(sourcePlanet, sourceTile, targetPlanet, targetTile)
    .WithSubdivisions(pathSubdivs)
    .WithArcHeight(pathArcHeight);

// Every frame
float elapsed = (float)NetworkManager.Singleton.ServerTime.Time - serverStartTime;
Vector3 pos = pPath.SamplePoint(Mathf.Clamp01(elapsed / travelTime));
```

The planets' orbits work the same way: the server syncs the orbit settings and the time the orbit started, and every client works out where each planet is from the server time. There's no network transform on the planets at all. The delivery pods use the same path code as the missiles.

## Small IDs

Items and structures are sent over the network as 2-byte IDs instead of names or asset references. The IDs are generated in the editor, and a lookup goes the other way so commands and debugging can still use readable names, like `add_resource iron_ore 10` in [UniTerminal](/project.html?id=uniterminal).

```csharp A 2-byte item ID
[Serializable]
public struct ItemID : INetworkSerializable, IEquatable<ItemID>
{
    public const ushort INVALID_ID = ushort.MinValue;
    [SerializeField] private ushort id;

    public void NetworkSerialize<T>(BufferSerializer<T> serializer) where T : IReaderWriter
        => serializer.SerializeValue(ref id);
}
```

Items, structures and recipes live in databases loaded through Addressables, all three in parallel while the intro video plays. Each database is split into smaller sub-databases, so adding content means adding an asset rather than editing one big list.

## Testing With UniTerminal

PlanetFactory is where most of [UniTerminal](/project.html?id=uniterminal) gets tested. Cheat commands like `add_resource`, `test_attack` and `destroy_tile` are only allowed when the server has cheats turned on. `nuke_planet` fires a missile at every single tile on a planet, which is a quick way to put the damage syncing under a lot of pressure.

![PlanetFactory stress test](/assets/uploads/nuke_command.webp)

## What's Next

The game doesn't have a win condition yet, and fog of war is only partly built, so for now every planet is visible to everyone. Right now there's one weapon and a first tier of buildings.

The conveyors are also temporary. The plan is to replace them with vehicles, like trucks, rovers or drones, that physically drive or fly items around the planet.
