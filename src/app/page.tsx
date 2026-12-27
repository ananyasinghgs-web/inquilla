import React from "react";
import { Navbar } from "@/components/Navbar";
import { HeroSection } from "@/components/HeroSection";
import { FeatureOverview } from "@/components/FeatureOverview";
import { WorkspacePreviews } from "@/components/WorkspacePreviews";
import { DocumentNavigatorSection } from "@/components/DocumentNavigatorSection";
import { HowItWorksSection } from "@/components/HowItWorksSection";
import { Footer } from "@/components/Footer";

export default function Home() {
  return (
    <div className="flex min-h-full flex-col bg-white">
      <Navbar />
      <main className="flex-1">
        <HeroSection />
        <FeatureOverview />
        <WorkspacePreviews />
        <DocumentNavigatorSection />
        <HowItWorksSection />
      </main>
      <Footer />
    </div>
  );
}
