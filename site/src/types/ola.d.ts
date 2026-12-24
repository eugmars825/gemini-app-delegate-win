declare module "ola" { export default function Ola<T extends number | Record<string, number>>(value: T, time?: number): T; }
