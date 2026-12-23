using System.Numerics;
using System.Runtime.CompilerServices;
using static System.MathF;
using V = System.Numerics.Vector3;

// Offline cloud painter for the forward sector of the sky. Angles are in radians.
class Clouds {
    const int Side = 128, Mask=Side-1;
    static readonly float[] lattice = new float[Side*Side*Side];
    static readonly V Light = Direction(.455f, .215f);
    static V Direction(float a, float e) => new(Sin(a)*Cos(e),Sin(e),Cos(a)*Cos(e));
    static float Sat(float x) => Math.Clamp(x,0f,1f);
    static float S(float x) => x*x*(3-2*x);
    static float Fade(float a,float b,float x)=>S(Sat((x-a)/(b-a)));
    static float Mix(float a,float b,float t)=>(b-a)*t+a;
    static V Mix(V a,V b,float t)=>a+(b-a)*t;
    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    static float N(V p){
        int i=(int)Floor(p.X),j=(int)Floor(p.Y),k=(int)Floor(p.Z);
        float x=S(p.X-i),y=S(p.Y-j),z=S(p.Z-k);
        int a=i&Mask,b=(i+1)&Mask,c=(j&Mask)<<7,d=((j+1)&Mask)<<7,e=(k&Mask)<<14,f=((k+1)&Mask)<<14;
        var l=lattice;
        return Mix(Mix(Mix(l[a+c+e],l[b+c+e],x),Mix(l[a+d+e],l[b+d+e],x),y), Mix(Mix(l[a+c+f],l[b+c+f],x),Mix(l[a+d+f],l[b+d+f],x),y),z);
    }
    static V Grow(V q)=>new((q.X*.81f+q.Z*.59f)*2.08f+9.2f,q.Y*2.09f+6.5f,(q.Z*.81f-q.X*.59f)*2.08f+31.7f);
    static float Fbm(V p,int k){
        float t=0,a=.50f; for(int i=0;i<k;i++){t+=a*N(p);p=Grow(p);a*=.515f;}return t;
    }
    static float Density(V p,int levels) {
        float h=p.Y+.002f*(p.X*p.X+p.Z*p.Z);
        if(h<.51f || h>3.4f)return 0;
        float edge=Fade(.51f,.96f,h)*Fade(3.4f,1.24f,h);
        V q=p*new V(.83f,1.22f,.73f)+new V(15.78f,9.2f,7.05f);
        float m=N(q)*.62f+N(Grow(q))*.26f;
        float window=Sat(1-Math.Abs(p.X-.489f*p.Z)/(1.05f+.16f*p.Z))*Fade(.0f,3.2f,p.Z);
        m+=.24f*edge-.228f*window-.757f;
        if(m<-.145f)return 0;
        V g=Grow(Grow(q));
        m+=.185f*N(g)-.074f;
        if(m<-.09f)return 0;
        g=Grow(g);
        float detail=.133f;
        for(int i=0; i<levels; i++){
            m+=detail*(N(g)-.46f); detail*=.52f;g=Grow(g);
        }
        return Sat(m*6.5f)*edge;
    }
    static V Paint(float a, float el,float jitter) {
        V eye=Direction(a,el);
        float cos=V.Dot(eye,Light);
        float d=(eye-Light).Length();
        float skyFactor=Pow(Sat((el+.02f)/.76f),.58f);
        float gl=Exp(-d*d*2.8f), near=Exp(-d*5.5f);
        V sky=Mix(new V(164,218,245),new V(6,47,92),skyFactor);
        V warm=Mix(new V(255,160,102),new V(255,177,118),Fade(0,.23f,el));
        sky=Mix(sky,warm,gl*.84f);
        V horizon=Mix(new V(135,175,196),new V(255,184,116),gl);
        float top=Max(0,el);
        V cirrus=eye*6.9f/(top+.19f);cirrus.Y*=.3f;cirrus.X*=.26f;
        float wisps=Fade(.46f,.80f,Fbm(cirrus+new V(.9f,5.9f,93.3f),7));
        sky=Mix(sky,new V(250,236,221),wisps*.44f);
        sky+=new V(100,76,44)*near+new V(120,114,70)*Exp(-d*22);
        float t=Max(.8f,.50f/Max(.025f,eye.Y+.035f));
        float transmission=1;
        V lightSum=new();
        float sunEdge=Pow(Sat(cos),12)*.65f+Pow(Sat(cos),64)*.42f;
        float end=Min(25,3.4f/Max(eye.Y,.03f));
        t+=jitter*(.016f+.0025f*t);
        if(el>-.03f) while(t<end && transmission>.002f){
            V p=eye*t;
            float ds=.008f+t*.00215f;
            float rho=Density(p,5);
            if(rho<.001f){ t+=ds*1.45f;continue; }
            float od=0, step=.045f, path=0;
            for(int j=0; j<8;j++){
                path+=step;od+=step*Density(p+Light*path,2);step*=1.52f;
            }
            float glow=Exp(-od*4.7f);
            float lit=Exp(-od*2.5f);
            float topness=Fade(.5f,2.35f,p.Y);
            var shade=Mix(new V(19,46,75),new V(87,125,152),topness);
            shade+=new V(44,32,28)*(1-rho);
            shade+=new V(63,59,50)*Exp(-od*1.1f)*(.6f+.4f*gl);
            shade+=new V(123,111,97)*lit+new V(104,53,21)*sunEdge*(lit+glow);
            shade=Mix(shade,horizon,1-Exp(-t*(.042f+.023f*gl)));
            float alpha=1-Exp(-ds*rho*16.5f);
            lightSum+=transmission*alpha*shade;transmission*=1-alpha;t+=ds;
        }
        var color=lightSum+transmission*sky;
        color=Mix(horizon,color,Fade(-.025f,.108f,el));
        color+=new V(50,34,20)*Exp(-d*4f);
        return color;
    }
    static void Main(string[] args){
        var rng=new Random(45628);for(int i=0;i<lattice.Length;i++)lattice[i]=rng.NextSingle();
        int w=int.Parse(args[0]),h=w/2;
        byte[] rgb=new byte[w*h*3];
        Parallel.For(0,h,new ParallelOptions{MaxDegreeOfParallelism=10},y=>{
            var r=new Random(3100+y);
            for(int x=0;x<w;x++){
                float a=(x+.5f)/w*2.8f-1.4f,e=1.15f-1.40f*(y+.5f)/h;
                V col=Paint(a,e,r.NextSingle());
                int i=(y*w+x)*3;
                for(int c=0;c<3;c++)rgb[i+c]=(byte)Math.Clamp((int)(col[c]+r.NextSingle()),0,255);
            }
        });
        File.WriteAllBytes(args[1],rgb);
    }
}


