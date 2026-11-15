"use client"
import { useLanguage } from "@/context/LanguageContext"

import Link from "next/link"
import { Fragment } from "react"
import DashH2 from "./DashH2"
import { ChevronRightIcon } from "lucide-react"

// `parents` ([{ label, href }]) replaces the single `category` crumb on pages nested deeper than one level
export default function GenericPage({ title, titleComponent, children, category, parents, side }) {
    const { t } = useLanguage()
    const crumbs = parents || (category && [{ label: t(category), href: "." }])
    return (
        <div className="flex-1 w-full">
            {crumbs && (
                <div className="flex flex-wrap items-center text-gray-200 gap-1 font-medium">
                    {crumbs.map(({ label, href }) => (
                        <Fragment key={href}>
                            <Link href={href} className="hover:underline">{label}</Link>
                            <ChevronRightIcon size={16} />
                        </Fragment>
                    ))}
                    <p className="">{title}</p>
                </div>
            )}
            <div className="flex justify-between items-center mb-4 flex-wrap gap-x-4">
                <div className="fade-in-up-fast min-w-0">
                    {titleComponent || <DashH2>{title}</DashH2>}
                </div>
                <div className="fade-in-up-slow text-white">
                    {side}
                </div>
            </div>
            {/* idk om man ska ha bakgrund eller inteee */}
            {/* <div className="fade-in-up-subtle flex-1 bg-white p-4 mx-auto max-w-4xl rounded-3xl w-full"> */}
            <div className="fade-in-up-subtle flex-1 mx-auto rounded-3xl w-full">
                {children}
            </div>
        </div>
    )
}
