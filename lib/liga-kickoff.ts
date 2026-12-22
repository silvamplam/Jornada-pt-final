const causes={
  tribute:"a homenagem antes do jogo",
  fog:"o nevoeiro",
  rain:"a chuva intensa",
  light:"uma falha na iluminação",
  pitch:"o estado do relvado",
  fans:"a entrada dos adeptos",
  emergency:"uma emergência médica",
  video:"uma avaria no sistema de videoárbitro",
} as const;
export type Cause=keyof typeof causes;
export type Notice={kickoff:string; checked:string; reason:Cause|"waiting"};

// A scheduled time alone is not evidence that the ball is still out of play.
export function kickoffMessage(status:string|null|undefined,start:string|null|undefined,now:number,n?:Notice) {
  const kickoff=Date.parse(start??""), age=now-kickoff;
  if (status!=="scheduled" || !(age>=30000 && age<10800000)) return null;
  const since=now-Date.parse(n?.checked??"");
  if (!n || Date.parse(n.kickoff)!==kickoff || !(since>=-5000 && since<85000) || Date.parse(n.checked)<kickoff)
    return "Aguarda-se a confirmação do início do jogo.";
  if (!Object.hasOwn(causes,n.reason)) return "O jogo ainda não começou.";
  const reason=causes[n.reason as Cause];
  return "O jogo ainda não começou. "+reason.charAt(0).toUpperCase()+reason.slice(1)+" atrasou o apito inicial.";
}
